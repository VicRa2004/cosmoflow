import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/tema_app.dart';
import '../../../core/widgets/estados.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../../../core/tiempo_real/eventos_en_vivo.dart';
import '../../../core/tiempo_real/turnos.dart';
import '../../organizaciones/api/organizaciones_api.dart';
import '../../organizaciones/services/contexto_organizacion_cache.dart';
import '../acciones_tarea.dart';
import '../api/tareas_api.dart';
import '../models/tarea_model.dart';
import '../widgets/calendario_tareas.dart';
import '../widgets/tarea_fila.dart';

/// Mes con las tareas abiertas (sin completadas ni canceladas), como en la web.
class CalendarioPage extends StatefulWidget {
  const CalendarioPage({
    super.key,
    required this.tareasApi,
    required this.acciones,
    this.organizacionesApi,
  });

  final TareasApi tareasApi;
  final AccionesTarea acciones;
  final OrganizacionesApi? organizacionesApi;

  @override
  State<CalendarioPage> createState() => _CalendarioPageState();
}

class _CalendarioPageState extends State<CalendarioPage> {
  late DateTime _mes;
  late String _seleccionado;
  late final ContextoOrganizacionCache? _contextoCache =
      widget.organizacionesApi == null
      ? null
      : ContextoOrganizacionCache(organizacionesApi: widget.organizacionesApi!);
  Map<String, List<TareaDto>> _porDia = const {};
  Map<int, UbicacionTarea> _ubicaciones = const <int, UbicacionTarea>{};
  bool _isCargando = false;
  String? _mensajeError;

  final _turnos = Turnos();
  final _turnosSecundarios = Turnos();

  @override
  void initState() {
    super.initState();
    final hoy = DateTime.now();
    _mes = DateTime(hoy.year, hoy.month);
    _seleccionado = diaLocal(hoy);
    EventosEnVivo.cambios[RecursoEnVivo.tareas]!.addListener(_alCambiarEnVivo);
    _cargar();
  }

  void _alCambiarEnVivo() {
    // Con cambios sin subir, lo del servidor los taparía: recarga la sincronización.
    final uid = widget.acciones.sesionStore.usuario?.id ?? 0;
    final sinSubir = widget.tareasApi.cola?.tienePendientes(uid) ?? false;
    if (!sinSubir) _cargar(silenciosa: true);
  }

  @override
  void dispose() {
    EventosEnVivo.cambios[RecursoEnVivo.tareas]!.removeListener(
      _alCambiarEnVivo,
    );
    super.dispose();
  }

  Future<void> _cargar({bool silenciosa = false}) async {
    final turno = _turnos.pedir(silenciosa: silenciosa);
    final turnoSecundario = _turnosSecundarios.pedir(silenciosa: true);
    final dias = diasDelMes(_mes.year, _mes.month);
    if (!silenciosa) {
      setState(() {
        _isCargando = true;
        _mensajeError = null;
      });
    }
    try {
      final tareas = await widget.tareasApi.calendario(
        diaLocal(dias.first),
        diaLocal(dias.last),
      );
      if (mounted && _turnos.aceptar(turno)) {
        setState(() {
          _porDia = agruparPorDia(tareas);
          _mensajeError = null;
        });
      }
      final cache = _contextoCache;
      if (cache != null) {
        final mapa = await cache.resolverParaTareas(tareas);
        if (mounted && _turnosSecundarios.aceptar(turnoSecundario)) {
          setState(() => _ubicaciones = mapa);
        }
      }
    } catch (_) {
      if (mounted && !silenciosa && _turnos.aceptar(turno)) {
        setState(() => _mensajeError = 'No se pudo cargar el calendario.');
      }
    } finally {
      if (mounted && !silenciosa) setState(() => _isCargando = false);
    }
  }

  void _mover(int meses) {
    setState(() => _mes = DateTime(_mes.year, _mes.month + meses));
    _cargar();
  }

  void _irAHoy() {
    final ahora = DateTime.now();
    final cambioMes = _mes.year != ahora.year || _mes.month != ahora.month;
    setState(() {
      _mes = DateTime(ahora.year, ahora.month);
      _seleccionado = diaLocal(ahora);
    });
    if (cambioMes) _cargar();
  }

  @override
  Widget build(BuildContext context) {
    final ahora = DateTime.now();
    final hoy = diaLocal(ahora);
    final mostrandoHoy =
        _mes.year == ahora.year &&
        _mes.month == ahora.month &&
        _seleccionado == hoy;
    final tareasDia = _porDia[_seleccionado] ?? const <TareaDto>[];

    return Scaffold(
      appBar: AppBar(
        title: Text(tituloMes(_mes)),
        actions: <Widget>[
          if (!mostrandoHoy)
            TextButton(onPressed: _irAHoy, child: const Text('Hoy')),
          IconButton(
            tooltip: 'Mes anterior',
            icon: const Icon(LucideIcons.chevronLeft),
            onPressed: () => _mover(-1),
          ),
          IconButton(
            tooltip: 'Mes siguiente',
            icon: const Icon(LucideIcons.chevronRight),
            onPressed: () => _mover(1),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _cargar,
        child: ListView(
          padding: const EdgeInsets.only(top: 8, bottom: 40),
          children: <Widget>[
            if (_isCargando)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(TemaApp.radioCompleto),
                  child: const LinearProgressIndicator(minHeight: 3),
                ),
              ),
            CuadriculaMes(
              mes: _mes,
              seleccionado: _seleccionado,
              porDia: _porDia,
              onSeleccionar: (dia) => setState(() => _seleccionado = dia),
            ),
            const SizedBox(height: 20),
            if (_mensajeError != null)
              EstadoError(mensaje: _mensajeError!, onReintentar: _cargar)
            else if (tareasDia.isEmpty)
              const EstadoVacio(
                icono: LucideIcons.calendarCheck,
                titulo: 'Día libre',
                mensaje: 'No hay tareas abiertas para este día.',
              )
            else
              TarjetaSeccion(
                titulo: etiquetaDia(_seleccionado, hoy),
                contador: tareasDia.length,
                divisorIndent: 56,
                children: <Widget>[
                  for (final t in tareasDia)
                    TareaFila(
                      tarea: t,
                      ubicacion: _ubicaciones[t.id],
                      mostrarEstado: false,
                      onTap: () async {
                        await widget.acciones.abrirDetalle(
                          context,
                          t,
                          ubicacion: _ubicaciones[t.id],
                        );
                        _cargar();
                      },
                    ),
                ],
              ),
          ],
        ),
      ),
    );
  }
}
