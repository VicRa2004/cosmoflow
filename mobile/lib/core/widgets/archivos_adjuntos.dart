import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../api/adjuntos_api.dart';
import '../theme/colores_noche_indigo.dart';
import 'avisos.dart';
import 'confirmar.dart';

/// Archivos adjuntos de una tarea o nota (`recurso`: `tareas` o `notas`): la
/// lista para descargarlos y, con [puedeEditar], subir desde el selector de
/// archivos del sistema y quitarlos.
class ArchivosAdjuntos extends StatefulWidget {
  const ArchivosAdjuntos({
    super.key,
    required this.recurso,
    required this.id,
    required this.adjuntosApi,
    this.puedeEditar = false,
  });

  final String recurso;
  final int id;
  final AdjuntosApi adjuntosApi;
  final bool puedeEditar;

  @override
  State<ArchivosAdjuntos> createState() => _ArchivosAdjuntosState();
}

class _ArchivosAdjuntosState extends State<ArchivosAdjuntos> {
  List<ArchivoDto>? _archivos;
  bool _error = false;

  /// Nombre y progreso (0–1) del que se está subiendo.
  ({String nombre, double fraccion})? _subiendo;

  @override
  void initState() {
    super.initState();
    _cargar();
  }

  Future<void> _cargar() async {
    try {
      final archivos = await widget.adjuntosApi.listarArchivos(
        widget.recurso,
        widget.id,
      );
      if (mounted) {
        setState(() {
          _archivos = archivos;
          _error = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _error = true);
    }
  }

  Future<void> _subir() async {
    final elegidos = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: extensionesArchivo,
    );
    for (final archivo in elegidos) {
      if (!mounted) return;
      setState(() => _subiendo = (nombre: archivo.name, fraccion: 0));
      final bytes = await archivo.readAsBytes();
      if (!mounted) return;
      // El backend valida tipo y tamaño y su mensaje sale en el aviso.
      await ejecutarConAviso(
        context,
        () => widget.adjuntosApi.subirArchivo(
          widget.recurso,
          widget.id,
          bytes: bytes,
          nombre: archivo.name,
          onProgreso: (fraccion) {
            if (mounted) {
              setState(
                () => _subiendo = (nombre: archivo.name, fraccion: fraccion),
              );
            }
          },
        ),
        error: 'No se pudo subir ${archivo.name}.',
      );
    }
    if (mounted) setState(() => _subiendo = null);
    await _cargar();
  }

  Future<void> _descargar(ArchivoDto archivo) async {
    await ejecutarConAviso(
      context,
      () async {
        final bytes = await widget.adjuntosApi.descargarArchivo(archivo);
        final guardado = await FilePicker.saveFile(
          fileName: archivo.nombre,
          bytes: bytes,
          mimeType: archivo.tipo,
        );
        if (guardado == null) throw StateError('cancelado');
      },
      error: 'No se guardó ${archivo.nombre}.',
      exito: '${archivo.nombre} guardado.',
    );
  }

  Future<void> _eliminar(ArchivoDto archivo) async {
    final ok = await confirmar(
      context,
      titulo: '¿Quitar el archivo?',
      mensaje: '«${archivo.nombre}» se borrará para todos los que lo ven.',
      accion: 'Quitar',
    );
    if (!ok || !mounted) return;
    final hecho = await ejecutarConAviso(
      context,
      () => widget.adjuntosApi.eliminarArchivo(archivo),
      error: 'No se pudo quitar el archivo.',
    );
    if (hecho) await _cargar();
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    final archivos = _archivos ?? const <ArchivoDto>[];
    final subiendo = _subiendo;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(
              child: Text(
                archivos.isEmpty
                    ? 'Archivos adjuntos'
                    : 'Archivos adjuntos (${archivos.length})',
                style: textTheme.titleMedium,
              ),
            ),
            if (widget.puedeEditar)
              TextButton.icon(
                onPressed: subiendo == null ? _subir : null,
                icon: const Icon(LucideIcons.upload, size: 18),
                label: const Text('Subir'),
              ),
          ],
        ),
        if (subiendo != null) ...<Widget>[
          Text(
            'Subiendo ${subiendo.nombre}…',
            style: textTheme.bodySmall,
            overflow: TextOverflow.ellipsis,
          ),
          const SizedBox(height: 4),
          LinearProgressIndicator(value: subiendo.fraccion),
        ],
        if (_error)
          Text(
            'No se pudieron cargar los archivos.',
            style: textTheme.bodySmall?.copyWith(color: colores.tintaTenue),
          )
        else if (_archivos != null && archivos.isEmpty)
          Text(
            'Sin archivos adjuntos.',
            style: textTheme.bodySmall?.copyWith(color: colores.tintaTenue),
          ),
        for (final archivo in archivos)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(_icono(archivo.nombre), color: colores.tintaTenue),
            title: Text(archivo.nombre, overflow: TextOverflow.ellipsis),
            subtitle: Text(
              <String>[
                _tamano(archivo.bytes),
                if (archivo.autorNombre.isNotEmpty) archivo.autorNombre,
                if (archivo.createdAt != null) _fecha(archivo.createdAt!),
              ].join(' · '),
              overflow: TextOverflow.ellipsis,
            ),
            onTap: () => _descargar(archivo),
            trailing: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                IconButton(
                  tooltip: 'Descargar',
                  icon: const Icon(LucideIcons.download, size: 20),
                  onPressed: () => _descargar(archivo),
                ),
                if (widget.puedeEditar)
                  IconButton(
                    tooltip: 'Quitar',
                    color: colores.rosePeligro,
                    icon: const Icon(LucideIcons.trash2, size: 20),
                    onPressed: () => _eliminar(archivo),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}

IconData _icono(String nombre) {
  final ext = nombre.split('.').last.toLowerCase();
  return switch (ext) {
    'zip' => LucideIcons.fileArchive,
    'png' || 'jpg' || 'jpeg' || 'webp' => LucideIcons.fileImage,
    'csv' || 'tsv' || 'xls' || 'xlsx' || 'ods' => LucideIcons.fileSpreadsheet,
    'sql' || 'json' || 'xml' || 'yaml' || 'yml' => LucideIcons.fileCode,
    _ => LucideIcons.fileText,
  };
}

String _tamano(int bytes) => bytes < 1024
    ? '$bytes B'
    : bytes < 1024 * 1024
    ? '${(bytes / 1024).toStringAsFixed(0)} KB'
    : '${(bytes / 1024 / 1024).toStringAsFixed(1)} MB';

String _fecha(DateTime fecha) {
  final l = fecha.toLocal();
  String dos(int n) => n.toString().padLeft(2, '0');
  return '${dos(l.day)}/${dos(l.month)}/${l.year} ${dos(l.hour)}:${dos(l.minute)}';
}
