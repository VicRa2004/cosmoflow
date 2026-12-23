import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/api/adjuntos_api.dart';
import '../../../core/widgets/archivos_adjuntos.dart';
import '../../../core/auth/sesion_store.dart';
import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/avisos.dart';
import '../../../core/widgets/confirmar.dart';
import '../../../core/widgets/contenido_markdown.dart';
import '../../../core/widgets/estados.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../../../core/offline/operacion_pendiente.dart';
import '../../../core/tiempo_real/eventos_en_vivo.dart';
import '../../../core/tiempo_real/turnos.dart';
import '../api/notas_api.dart';
import '../models/nota_model.dart';
import '../widgets/enlaces_entrantes_section.dart';
import '../widgets/mover_a_carpeta_sheet.dart';
import 'historial_nota_page.dart';
import 'nota_editor_page.dart';

enum _MenuNotaDetalle { historial, mover, duplicar, eliminar }

/// `/notas/:id`: lectura editorial limpia estilo Obsidian / Apple Notes.
class NotaDetallePage extends StatefulWidget {
  const NotaDetallePage({
    super.key,
    required this.id,
    required this.sesionStore,
    required this.notasApi,
    this.args = const NotaEditorArgs(),
  });

  final int id;
  final SesionStore sesionStore;
  final NotasApi notasApi;
  final NotaEditorArgs args;

  @override
  State<NotaDetallePage> createState() => _NotaDetallePageState();
}

class _NotaDetallePageState extends State<NotaDetallePage> {
  late NotaDto? _nota = widget.args.nota;
  List<EnlaceEntranteDto> _enlacesEntrantes = const <EnlaceEntranteDto>[];
  String? _mensajeError;
  final _turnos = Turnos();
  final _turnosEnlaces = Turnos();

  bool get _tieneRed => widget.notasApi.conectividad?.tieneRed ?? true;

  @override
  void initState() {
    super.initState();
    EventosEnVivo.cambios[RecursoEnVivo.notas]!.addListener(_alCambiarEnVivo);
    _cargar();
  }

  void _alCambiarEnVivo() {
    final uid = widget.sesionStore.usuario?.id ?? 0;
    final cola = widget.notasApi.cola;
    final sinSubir =
        cola?.esPendiente(uid, TipoEntidadOffline.nota, widget.id) ?? false;
    if (!sinSubir) _cargar(silenciosa: true);
  }

  @override
  void dispose() {
    EventosEnVivo.cambios[RecursoEnVivo.notas]!.removeListener(
      _alCambiarEnVivo,
    );
    super.dispose();
  }

  Future<void> _cargar({bool silenciosa = false}) async {
    final turno = _turnos.pedir(silenciosa: silenciosa);
    try {
      final nota = await widget.notasApi.obtenerUno(widget.id);
      if (!mounted) return;
      if (_turnos.aceptar(turno)) {
        setState(() {
          _nota = nota;
          _mensajeError = null;
        });
      }
      // Los enlaces se piden aunque la nota llegue vieja.
      final actual = _nota ?? nota;
      if (!actual.esLocal && _tieneRed) {
        _cargarEnlacesEntrantes(actual.id);
      }
    } catch (_) {
      // Un fallo en vivo no cuenta: la carga anterior aún puede llegar.
      if (mounted && !silenciosa && _nota == null && _turnos.aceptar(turno)) {
        setState(() => _mensajeError = 'No se pudo cargar la nota.');
      }
    }
  }

  Future<void> _cargarEnlacesEntrantes(int notaId) async {
    final turno = _turnosEnlaces.pedir(silenciosa: true);
    try {
      final enlaces = await widget.notasApi.obtenerEnlacesEntrantes(notaId);
      if (mounted && _turnosEnlaces.aceptar(turno)) {
        setState(() => _enlacesEntrantes = enlaces);
      }
    } catch (_) {}
  }

  Future<void> _abrirHistorial(NotaDto nota) async {
    final restaurada = await Navigator.of(context).push<NotaDto>(
      MaterialPageRoute<NotaDto>(
        builder: (_) => HistorialNotaPage(
          notaId: nota.id,
          notasApi: widget.notasApi,
          puedeRestaurar: widget.sesionStore.puede('notas:actualizar'),
        ),
      ),
    );
    if (restaurada != null && mounted) {
      _turnos.descartar();
      setState(() => _nota = restaurada);
      if (!restaurada.esLocal && _tieneRed) {
        _cargarEnlacesEntrantes(restaurada.id);
      }
    }
  }

  Future<void> _abrirWikilink(NotaDto nota, String titulo) async {
    final query = <String, String>{
      'titulo': titulo,
      if (nota.proyectoId != null) 'proyectoId': '${nota.proyectoId}',
    };
    final uri = Uri(path: '/notas/enlace', queryParameters: query);
    await context.push<void>(uri.toString());
  }

  Future<void> _editar(NotaDto nota) async {
    final a = widget.args;
    final guardada = await context.push<bool>(
      '/notas/${nota.id}/editar',
      extra: NotaEditorArgs(
        nota: nota,
        tags: a.tags,
        carpetas: a.carpetas,
        proyectoId: a.proyectoId ?? nota.proyectoId,
      ),
    );
    if (guardada ?? false) await _cargar();
  }

  Future<void> _alternarFijada(NotaDto nota) async {
    await ejecutarConAviso(
      context,
      () async {
        final actualizada = await widget.notasApi.alternarFijada(nota);
        if (mounted) {
          _turnos.descartar();
          setState(() => _nota = actualizada);
        }
      },
      error: 'No se pudo actualizar la nota.',
      exito: nota.isFijada ? 'Nota desfijada.' : 'Nota fijada.',
    );
  }

  Future<void> _mover(NotaDto nota) async {
    final destino = await mostrarMoverACarpetaSheet(
      context,
      titulo: 'Mover nota a…',
      carpetas: widget.args.carpetas,
      carpetaActualId: nota.carpetaId,
    );
    if (destino == null || !mounted || destino.carpetaId == nota.carpetaId) {
      return;
    }
    await ejecutarConAviso(
      context,
      () async {
        final actualizada = await widget.notasApi.moverNota(
          nota.id,
          destino.carpetaId,
        );
        if (mounted) {
          _turnos.descartar();
          setState(() => _nota = actualizada);
        }
      },
      error: 'No se pudo mover la nota.',
      exito: 'Nota movida.',
    );
  }

  Future<void> _duplicar(NotaDto nota) async {
    NotaDto? copia;
    final ok = await ejecutarConAviso(
      context,
      () async => copia = await widget.notasApi.duplicar(nota.id),
      error: 'No se pudo duplicar la nota.',
      exito: 'Nota duplicada.',
    );
    if (ok && copia != null && mounted) {
      await context.push<void>(
        '/notas/${copia!.id}',
        extra: NotaEditorArgs(
          nota: copia,
          tags: widget.args.tags,
          carpetas: widget.args.carpetas,
          proyectoId: widget.args.proyectoId ?? nota.proyectoId,
        ),
      );
    }
  }

  Future<void> _eliminar(NotaDto nota) async {
    final ok = await confirmar(
      context,
      titulo: '¿Eliminar nota?',
      mensaje: '«${nota.titulo}» se enviará a la papelera.',
      accion: 'Eliminar',
    );
    if (!ok || !mounted) return;
    final hecho = await ejecutarConAviso(
      context,
      () => widget.notasApi.eliminar(nota.id),
      error: 'No se pudo eliminar la nota.',
      exito: 'Nota eliminada.',
    );
    if (hecho && mounted) context.pop();
  }

  String? _fechaEdicion(DateTime? fecha) {
    if (fecha == null) return null;
    final l = fecha.toLocal();
    final d = l.day.toString().padLeft(2, '0');
    final m = l.month.toString().padLeft(2, '0');
    final h = l.hour.toString().padLeft(2, '0');
    final min = l.minute.toString().padLeft(2, '0');
    return 'Editada el $d/$m/${l.year} a las $h:$min';
  }

  @override
  Widget build(BuildContext context) {
    final nota = _nota;
    final store = widget.sesionStore;
    final colores = context.colores;
    final puedeActualizar = store.puede('notas:actualizar');
    final puedeCrear = store.puede('notas:crear');
    final puedeEliminar = store.puede('notas:eliminar');
    final puedeHistorial = nota != null && !nota.esLocal && _tieneRed;
    final tieneMenu =
        puedeHistorial || puedeActualizar || puedeCrear || puedeEliminar;

    return Scaffold(
      backgroundColor: colores.superficie,
      appBar: AppBar(
        backgroundColor: colores.superficie,
        actions: <Widget>[
          if (nota != null && puedeActualizar)
            IconButton(
              tooltip: nota.isFijada ? 'Desfijar' : 'Fijar',
              icon: Icon(
                nota.isFijada ? LucideIcons.pinOff : LucideIcons.pin,
                color: nota.isFijada ? colores.amberAviso : null,
              ),
              onPressed: () => _alternarFijada(nota),
            ),
          if (nota != null && puedeActualizar)
            IconButton(
              tooltip: 'Editar',
              icon: const Icon(LucideIcons.squarePen),
              onPressed: () => _editar(nota),
            ),
          if (nota != null && tieneMenu)
            PopupMenuButton<_MenuNotaDetalle>(
              icon: const Icon(LucideIcons.ellipsisVertical),
              onSelected: (accion) => switch (accion) {
                _MenuNotaDetalle.historial => _abrirHistorial(nota),
                _MenuNotaDetalle.mover => _mover(nota),
                _MenuNotaDetalle.duplicar => _duplicar(nota),
                _MenuNotaDetalle.eliminar => _eliminar(nota),
              },
              itemBuilder: (_) => <PopupMenuEntry<_MenuNotaDetalle>>[
                if (puedeHistorial)
                  const PopupMenuItem<_MenuNotaDetalle>(
                    value: _MenuNotaDetalle.historial,
                    child: Text('Historial de versiones'),
                  ),
                if (puedeActualizar)
                  const PopupMenuItem<_MenuNotaDetalle>(
                    value: _MenuNotaDetalle.mover,
                    child: Text('Mover a…'),
                  ),
                if (puedeCrear)
                  const PopupMenuItem<_MenuNotaDetalle>(
                    value: _MenuNotaDetalle.duplicar,
                    child: Text('Duplicar'),
                  ),
                if (puedeEliminar)
                  PopupMenuItem<_MenuNotaDetalle>(
                    value: _MenuNotaDetalle.eliminar,
                    child: Text(
                      'Eliminar',
                      style: TextStyle(color: colores.rosePeligro),
                    ),
                  ),
              ],
            ),
        ],
      ),
      body: nota == null
          ? (_mensajeError == null
                ? const EstadoCargando()
                : EstadoError(mensaje: _mensajeError!, onReintentar: _cargar))
          : RefreshIndicator(onRefresh: _cargar, child: _contenido(nota)),
    );
  }

  Widget _contenido(NotaDto nota) {
    final textTheme = Theme.of(context).textTheme;
    final colores = context.colores;
    final carpeta = widget.args.carpetas
        .where((c) => c.id == nota.carpetaId)
        .firstOrNull;
    final tags = widget.args.tags
        .where((t) => nota.tagIds.contains(t.id))
        .toList(growable: false);
    final fecha = _fechaEdicion(nota.updatedAt ?? nota.createdAt);

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 64),
      children: <Widget>[
        if (fecha != null) ...<Widget>[
          Text(
            fecha,
            style: textTheme.bodySmall?.copyWith(color: colores.tintaTenue),
          ),
          const SizedBox(height: 8),
        ],
        Text(nota.titulo, style: textTheme.headlineMedium),
        if (nota.isFijada || carpeta != null || tags.isNotEmpty) ...<Widget>[
          const SizedBox(height: 12),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: <Widget>[
              if (nota.isFijada)
                InsigniaPill(
                  texto: 'Fijada',
                  icono: LucideIcons.pin,
                  colorTexto: colores.amberAviso,
                  colorFondo: colores.amberSuave,
                ),
              if (carpeta != null)
                InsigniaPill(
                  texto: carpeta.nombre,
                  icono: LucideIcons.folder,
                  colorTexto: colores.indigoMarca,
                  colorFondo: colores.indigoSuave,
                ),
              for (final tag in tags)
                InsigniaPill(
                  texto: '#${tag.nombre}',
                  colorTexto: colores.indigoMarca,
                  colorFondo: colores.indigoSuave,
                ),
            ],
          ),
        ],
        const SizedBox(height: 18),
        Divider(color: colores.borde, height: 1),
        const SizedBox(height: 18),
        ContenidoMarkdown(
          texto: nota.contenido,
          adjuntosApi: AdjuntosApi(apiClient: widget.notasApi.apiClient),
          onTapWikilink: (titulo) => _abrirWikilink(nota, titulo),
        ),
        if (_enlacesEntrantes.isNotEmpty) ...<Widget>[
          const SizedBox(height: 24),
          EnlacesEntrantesSection(
            enlaces: _enlacesEntrantes,
            onAbrir: (enlace) => context.push<void>(
              '/notas/${enlace.id}',
              extra: NotaEditorArgs(
                tags: widget.args.tags,
                carpetas: widget.args.carpetas,
                proyectoId: widget.args.proyectoId ?? nota.proyectoId,
              ),
            ),
          ),
        ],
        if (!nota.esLocal && _tieneRed) ...<Widget>[
          const SizedBox(height: 24),
          ArchivosAdjuntos(
            recurso: 'notas',
            id: nota.id,
            adjuntosApi: AdjuntosApi(apiClient: widget.notasApi.apiClient),
            puedeEditar: widget.sesionStore.puede('notas:actualizar'),
          ),
        ],
      ],
    );
  }
}
