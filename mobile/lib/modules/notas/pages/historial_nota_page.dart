import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/api/adjuntos_api.dart';
import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/theme/tema_app.dart';
import '../../../core/widgets/avisos.dart';
import '../../../core/widgets/confirmar.dart';
import '../../../core/widgets/contenido_markdown.dart';
import '../../../core/widgets/estados.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../api/notas_api.dart';
import '../models/nota_model.dart';

String _formatoFechaVersion(DateTime fecha) {
  final l = fecha.toLocal();
  final d = l.day.toString().padLeft(2, '0');
  final m = l.month.toString().padLeft(2, '0');
  final h = l.hour.toString().padLeft(2, '0');
  final min = l.minute.toString().padLeft(2, '0');
  return '$d/$m/${l.year} · $h:$min';
}

/// `/notas/:id/historial`: lista versiones anteriores de la nota, permite verlas
/// y restaurarlas (devolviendo la `NotaDto` restaurada al hacer `pop`).
class HistorialNotaPage extends StatefulWidget {
  const HistorialNotaPage({
    super.key,
    required this.notaId,
    required this.notasApi,
    required this.puedeRestaurar,
    this.cargarAlIniciar = true,
  });

  final int notaId;
  final NotasApi notasApi;
  final bool puedeRestaurar;
  final bool cargarAlIniciar;

  @override
  State<HistorialNotaPage> createState() => _HistorialNotaPageState();
}

class _HistorialNotaPageState extends State<HistorialNotaPage> {
  List<VersionNotaIndiceDto> _versiones = const <VersionNotaIndiceDto>[];
  bool _cargando = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.cargarAlIniciar) _cargar();
  }

  Future<void> _cargar() async {
    setState(() {
      _cargando = _versiones.isEmpty;
      _error = null;
    });
    try {
      final lista = await widget.notasApi.obtenerVersiones(widget.notaId);
      if (mounted) setState(() => _versiones = lista);
    } catch (_) {
      if (mounted && _versiones.isEmpty) {
        setState(() => _error = 'No se pudo cargar el historial de versiones.');
      }
    } finally {
      if (mounted) setState(() => _cargando = false);
    }
  }

  Future<void> _abrirVersion(VersionNotaIndiceDto indice) async {
    final restaurada = await Navigator.of(context).push<NotaDto>(
      MaterialPageRoute<NotaDto>(
        builder: (_) => _VersionNotaDetallePage(
          notaId: widget.notaId,
          indice: indice,
          notasApi: widget.notasApi,
          puedeRestaurar: widget.puedeRestaurar,
        ),
      ),
    );
    if (restaurada != null && mounted) {
      Navigator.of(context).pop(restaurada);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Historial de versiones')),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _cargar,
          child: _cargando
              ? const EstadoCargando()
              : _error != null
              ? EstadoError(mensaje: _error!, onReintentar: _cargar)
              : _versiones.isEmpty
              ? ListView(
                  children: const <Widget>[
                    SizedBox(height: 32),
                    EstadoVacio(
                      icono: LucideIcons.history,
                      titulo: 'Sin versiones anteriores',
                      mensaje: 'Aparecerán aquí cuando edites la nota.',
                    ),
                  ],
                )
              : ListView(
                  padding: const EdgeInsets.only(top: 12, bottom: 32),
                  children: <Widget>[
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 10,
                        ),
                        decoration: BoxDecoration(
                          color: colores.elevada,
                          borderRadius: BorderRadius.circular(
                            TemaApp.radioControl,
                          ),
                          border: Border.all(color: colores.borde),
                        ),
                        child: Row(
                          children: <Widget>[
                            Icon(
                              LucideIcons.clock,
                              size: 16,
                              color: colores.tintaTenue,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                'Se guarda una versión al editar el título o el contenido, como mucho cada 10 minutos (hasta 50).',
                                style: textTheme.bodySmall?.copyWith(
                                  color: colores.tintaSuave,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    TarjetaSeccion(
                      titulo: 'Versiones guardadas',
                      contador: _versiones.length,
                      divisorIndent: 62,
                      children: <Widget>[
                        for (final v in _versiones)
                          ListTile(
                            onTap: () => _abrirVersion(v),
                            leading: IconoCaja(
                              icono: LucideIcons.history,
                              color: colores.indigoMarca,
                              fondo: colores.indigoSuave,
                              dimension: 34,
                              tamanoIcono: 17,
                            ),
                            title: Text(
                              _formatoFechaVersion(v.editadaEn),
                              style: textTheme.bodyLarge?.copyWith(
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                            subtitle: Text(
                              v.titulo,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: textTheme.bodySmall,
                            ),
                            trailing: Icon(
                              LucideIcons.chevronRight,
                              size: 18,
                              color: colores.tintaTenue,
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
        ),
      ),
    );
  }
}

class _VersionNotaDetallePage extends StatefulWidget {
  const _VersionNotaDetallePage({
    required this.notaId,
    required this.indice,
    required this.notasApi,
    required this.puedeRestaurar,
  });

  final int notaId;
  final VersionNotaIndiceDto indice;
  final NotasApi notasApi;
  final bool puedeRestaurar;

  @override
  State<_VersionNotaDetallePage> createState() =>
      _VersionNotaDetallePageState();
}

class _VersionNotaDetallePageState extends State<_VersionNotaDetallePage> {
  VersionNotaDto? _version;
  bool _cargando = true;
  bool _restaurando = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _cargar();
  }

  Future<void> _cargar() async {
    setState(() {
      _cargando = true;
      _error = null;
    });
    try {
      final detalle = await widget.notasApi.obtenerVersion(
        widget.notaId,
        widget.indice.id,
      );
      if (mounted) setState(() => _version = detalle);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'No se pudo cargar esta versión.');
      }
    } finally {
      if (mounted) setState(() => _cargando = false);
    }
  }

  Future<void> _restaurar() async {
    final version = _version;
    if (version == null || _restaurando) return;
    final ok = await confirmar(
      context,
      titulo: '¿Restaurar esta versión?',
      mensaje:
          'La nota volverá al contenido del ${_formatoFechaVersion(version.editadaEn)}. Lo que tenías ahora se conservará en el historial.',
      accion: 'Restaurar',
    );
    if (!ok || !mounted) return;
    setState(() => _restaurando = true);
    NotaDto? restaurada;
    try {
      final hecho = await ejecutarConAviso(
        context,
        () async => restaurada = await widget.notasApi.restaurarVersion(
          widget.notaId,
          version.id,
        ),
        error: 'No se pudo restaurar la versión.',
        exito: 'Versión restaurada.',
      );
      if (hecho && restaurada != null && mounted) {
        Navigator.of(context).pop(restaurada);
      }
    } finally {
      if (mounted) setState(() => _restaurando = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    final version = _version;

    return Scaffold(
      backgroundColor: colores.superficie,
      appBar: AppBar(
        backgroundColor: colores.superficie,
        title: Text(_formatoFechaVersion(widget.indice.editadaEn)),
        actions: <Widget>[
          if (widget.puedeRestaurar && version != null)
            TextButton(
              onPressed: _restaurando ? null : _restaurar,
              child: Text(_restaurando ? 'Restaurando…' : 'Restaurar'),
            ),
        ],
      ),
      body: SafeArea(
        child: _cargando
            ? const EstadoCargando()
            : _error != null || version == null
            ? EstadoError(
                mensaje: _error ?? 'No se pudo cargar esta versión.',
                onReintentar: _cargar,
              )
            : ListView(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 48),
                children: <Widget>[
                  Text(version.titulo, style: textTheme.headlineMedium),
                  const SizedBox(height: 16),
                  Divider(color: colores.borde, height: 1),
                  const SizedBox(height: 16),
                  ContenidoMarkdown(
                    texto: version.contenido,
                    adjuntosApi: AdjuntosApi(
                      apiClient: widget.notasApi.apiClient,
                    ),
                  ),
                ],
              ),
      ),
    );
  }
}
