import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/auth/sesion_store.dart';
import '../../../core/widgets/avisos.dart';
import '../../../core/widgets/confirmar.dart';
import '../../../core/widgets/estados.dart';
import '../../../core/widgets/filtro_desplegable.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../../../core/tiempo_real/eventos_en_vivo.dart';
import '../../../core/tiempo_real/turnos.dart';
import '../api/recordatorios_api.dart';
import '../models/recordatorio_model.dart';
import '../widgets/recordatorio_fila.dart';

/// `/recordatorios`: avisos independientes (pagos, renovaciones, reuniones…),
/// personales o de organización, de una vez o periódicos.
class RecordatoriosPage extends StatefulWidget {
  const RecordatoriosPage({
    super.key,
    required this.sesionStore,
    required this.recordatoriosApi,
    this.cargarAlIniciar = true,
  });

  final SesionStore sesionStore;
  final RecordatoriosApi recordatoriosApi;
  final bool cargarAlIniciar;

  @override
  State<RecordatoriosPage> createState() => _RecordatoriosPageState();
}

class _RecordatoriosPageState extends State<RecordatoriosPage> {
  List<RecordatorioDto> _datos = const <RecordatorioDto>[];
  String? _ambito;
  EstadoRecordatorio? _estado;
  bool _cargando = false;
  String? _error;

  final _turnos = Turnos();

  RecordatoriosApi get _api => widget.recordatoriosApi;

  @override
  void initState() {
    super.initState();
    EventosEnVivo.cambios[RecursoEnVivo.recordatorios]!.addListener(
      _alCambiarEnVivo,
    );
    if (widget.cargarAlIniciar) _cargar();
  }

  void _alCambiarEnVivo() => _cargar(silenciosa: true);

  @override
  void dispose() {
    EventosEnVivo.cambios[RecursoEnVivo.recordatorios]!.removeListener(
      _alCambiarEnVivo,
    );
    super.dispose();
  }

  Future<void> _cargar({bool silenciosa = false}) async {
    final turno = _turnos.pedir(silenciosa: silenciosa);
    if (!silenciosa) {
      setState(() {
        _cargando = _datos.isEmpty;
        _error = null;
      });
    }
    try {
      // shortcut: solo la primera página de 50; añadir «Cargar más» si alguien pasa de ahí.
      final pagina = await _api.obtenerTodos(ambito: _ambito, estado: _estado);
      if (mounted && _turnos.aceptar(turno)) {
        setState(() {
          _datos = pagina.datos;
          _error = null;
        });
      }
    } catch (_) {
      if (mounted && !silenciosa && _turnos.aceptar(turno)) {
        setState(() => _error = 'No se pudieron cargar los recordatorios.');
      }
    } finally {
      if (mounted && !silenciosa) setState(() => _cargando = false);
    }
  }

  Future<void> _abrirEditor([RecordatorioDto? r]) async {
    final guardado = await context.push<bool>(
      r == null ? '/recordatorios/nuevo' : '/recordatorios/${r.id}/editar',
      extra: r,
    );
    if (guardado ?? false) await _cargar();
  }

  Future<void> _accion(RecordatorioDto r, AccionRecordatorio accion) async {
    final bool ok;
    switch (accion) {
      case AccionRecordatorio.editar:
        await _abrirEditor(r);
        return;
      case AccionRecordatorio.pausar:
        ok = await ejecutarConAviso(
          context,
          () => _api.pausar(r.id),
          error: 'No se pudo pausar el recordatorio.',
          exito: 'Recordatorio pausado.',
        );
      case AccionRecordatorio.activar:
        ok = await ejecutarConAviso(
          context,
          () => _api.activar(r.id),
          error: 'No se pudo activar el recordatorio.',
          exito: 'Recordatorio activado.',
        );
      case AccionRecordatorio.eliminar:
        final confirmado = await confirmar(
          context,
          titulo: '¿Enviar recordatorio a la papelera?',
          mensaje: '«${r.titulo}» pasará a la papelera durante 30 días.',
          accion: 'Enviar a la papelera',
        );
        if (!confirmado || !mounted) return;
        ok = await ejecutarConAviso(
          context,
          () => _api.eliminar(r.id),
          error: 'No se pudo eliminar el recordatorio.',
          exito: 'Recordatorio enviado a la papelera.',
        );
    }
    if (ok) await _cargar();
  }

  @override
  Widget build(BuildContext context) {
    final store = widget.sesionStore;
    final filtrando = _ambito != null || _estado != null;

    return Scaffold(
      appBar: AppBar(title: const Text('Recordatorios')),
      floatingActionButton: store.puede('recordatorios:crear')
          ? FloatingActionButton.extended(
              heroTag: 'fab-recordatorios',
              onPressed: _abrirEditor,
              icon: const Icon(LucideIcons.plus, size: 20),
              label: const Text('Nuevo recordatorio'),
            )
          : null,
      body: RefreshIndicator(
        onRefresh: _cargar,
        child: ListView(
          padding: const EdgeInsets.only(top: 8, bottom: 104),
          children: <Widget>[
            BarraFiltros(
              children: <Widget>[
                FiltroDesplegable<String>(
                  titulo: 'Ámbito',
                  textoTodos: 'Todos los ámbitos',
                  opciones: const <String, String>{
                    'personal': 'Personales',
                    'organizacion': 'Organización',
                  },
                  valor: _ambito,
                  onChanged: (v) {
                    setState(() => _ambito = v);
                    _cargar();
                  },
                ),
                FiltroDesplegable<EstadoRecordatorio>(
                  titulo: 'Estado',
                  textoTodos: 'Todos los estados',
                  opciones: <EstadoRecordatorio, String>{
                    for (final e in EstadoRecordatorio.values) e: e.etiqueta,
                  },
                  valor: _estado,
                  onChanged: (v) {
                    setState(() => _estado = v);
                    _cargar();
                  },
                ),
              ],
            ),
            if (_cargando)
              const EstadoCargando()
            else if (_error != null)
              EstadoError(mensaje: _error!, onReintentar: _cargar)
            else if (_datos.isEmpty)
              EstadoVacio(
                icono: LucideIcons.bell,
                titulo: 'No hay recordatorios',
                mensaje: filtrando
                    ? 'Ningún recordatorio coincide con los filtros.'
                    : 'Crea uno para recibir un aviso a la hora indicada, una vez o de forma periódica.',
              )
            else
              TarjetaSeccion(
                divisorIndent: 62,
                children: <Widget>[
                  for (final r in _datos)
                    RecordatorioFila(
                      recordatorio: r,
                      puedeActualizar: store.puede('recordatorios:actualizar'),
                      puedeEliminar: store.puede('recordatorios:eliminar'),
                      onAccion: (a) => _accion(r, a),
                    ),
                ],
              ),
          ],
        ),
      ),
    );
  }
}
