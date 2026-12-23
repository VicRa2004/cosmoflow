import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/auth/sesion_store.dart';
import '../../../core/offline/aviso_pendientes.dart';
import '../../../core/offline/operacion_pendiente.dart';
import '../../../core/offline/sincronizador_offline.dart';
import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/avisos.dart';
import '../../../core/widgets/confirmar.dart';
import '../../../core/widgets/estados.dart';
import '../../../core/widgets/filtro_desplegable.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../../../core/tiempo_real/eventos_en_vivo.dart';
import '../../../core/tiempo_real/turnos.dart';
import '../../organizaciones/api/organizaciones_api.dart';
import '../../organizaciones/services/contexto_organizacion_cache.dart';
import '../../tags/models/tag_model.dart';
import '../acciones_tarea.dart';
import '../api/tareas_api.dart';
import '../models/tarea_model.dart';
import '../widgets/barra_lote_tareas.dart';
import '../widgets/calendario_tareas.dart';
import '../widgets/selector_destino_tarea_sheet.dart';
import '../widgets/tablero_tareas.dart';
import '../widgets/tarea_fila.dart';
import '../widgets/tarea_form.dart';

/// Cómo se ven las tareas de un destino. Con el nombre se guarda la elegida.
enum VistaTareas {
  lista('Lista'),
  tablero('Tablero'),
  calendario('Calendario');

  const VistaTareas(this.etiqueta);

  final String etiqueta;
}

/// Vista `/tareas` (o lista/tablero/calendario de organización, equipo o proyecto).
class TareasPage extends StatefulWidget {
  const TareasPage({
    super.key,
    required this.sesionStore,
    required this.tareasApi,
    this.organizacionesApi,
    this.sincronizador,
    this.organizacionId,
    this.equipoId,
    this.proyectoId,
    this.tags = const <TagDto>[],
    this.responsables = const <ResponsableCandidato>[],
    this.puedeCrear,
    this.mostrarAppBar = true,
    this.encabezadoExtra,
    this.cargarAlIniciar = true,
  });

  final SesionStore sesionStore;
  final TareasApi tareasApi;
  final OrganizacionesApi? organizacionesApi;
  final SincronizadorOffline? sincronizador;
  final int? organizacionId;
  final int? equipoId;
  final int? proyectoId;
  final List<TagDto> tags;
  final List<ResponsableCandidato> responsables;
  final bool? puedeCrear;
  final bool mostrarAppBar;
  final Widget? encabezadoExtra;
  final bool cargarAlIniciar;

  @override
  State<TareasPage> createState() => _TareasPageState();
}

class _TareasPageState extends State<TareasPage> {
  static const int _limiteTodas = 200;

  final _busqueda = TextEditingController();

  /// Lo último enviado desde el buscador: ninguna recarga aplica texto a medias.
  String _busquedaEnviada = '';
  late final ContextoOrganizacionCache? _contextoCache =
      widget.organizacionesApi == null
      ? null
      : ContextoOrganizacionCache(organizacionesApi: widget.organizacionesApi!);
  List<TareaDto> _tareas = const <TareaDto>[];
  Map<int, UbicacionTarea> _ubicaciones = const <int, UbicacionTarea>{};
  int _totalElementos = 0;
  // Como en la web: por defecto, solo las pendientes.
  EstadoTarea? _filtroEstado = EstadoTarea.pendiente;
  OrdenTareas? _orden;
  bool _soloAsignadas = false;
  bool _soloFijadas = false;
  VistaTareas _vista = VistaTareas.lista;
  bool _isCargando = false;
  bool _aplicandoLote = false;
  final Set<int> _seleccionadas = <int>{};
  String? _mensajeError;
  bool _estabaSincronizando = false;

  final _turnos = Turnos();
  final _turnosSecundarios = Turnos();

  bool get _enTablero => _vista == VistaTareas.tablero;
  bool get _enLista => _vista == VistaTareas.lista;

  /// Cada proyecto recuerda su vista (como la web); lo demás abre en lista.
  String? get _claveVista => widget.proyectoId == null
      ? null
      : 'cosmoflow:vista-proyecto:${widget.proyectoId}';

  bool get _enModoSeleccion => _seleccionadas.isNotEmpty;

  AccionesTarea get _acciones => AccionesTarea(
    sesionStore: widget.sesionStore,
    tareasApi: widget.tareasApi,
    organizacionId: widget.organizacionId,
    equipoId: widget.equipoId,
    proyectoId: widget.proyectoId,
    tags: widget.tags,
    responsables: widget.responsables,
  );

  @override
  void initState() {
    super.initState();
    _estabaSincronizando = widget.sincronizador?.sincronizando ?? false;
    widget.sincronizador?.addListener(_alCambiarSincronizador);
    EventosEnVivo.cambios[RecursoEnVivo.tareas]!.addListener(_alCambiarEnVivo);
    _iniciar();
  }

  Future<void> _iniciar() async {
    final clave = _claveVista;
    if (clave != null) {
      final nombre = (await SharedPreferences.getInstance()).getString(clave);
      if (!mounted) return;
      final guardada = VistaTareas.values
          .where((v) => v.name == nombre)
          .firstOrNull;
      if (guardada != null) setState(() => _vista = guardada);
    }
    if (widget.cargarAlIniciar) await _cargar();
  }

  void _alCambiarSincronizador() {
    final ahora = widget.sincronizador?.sincronizando ?? false;
    if (_estabaSincronizando && !ahora && mounted) {
      _cargar();
    }
    _estabaSincronizando = ahora;
  }

  void _alCambiarEnVivo() {
    // Con cambios sin subir, lo del servidor los taparía: recarga la sincronización.
    final uid = widget.sesionStore.usuario?.id ?? 0;
    final sinSubir = widget.tareasApi.cola?.tienePendientes(uid) ?? false;
    if (!sinSubir) _cargar(silenciosa: true);
  }

  @override
  void dispose() {
    widget.sincronizador?.removeListener(_alCambiarSincronizador);
    EventosEnVivo.cambios[RecursoEnVivo.tareas]!.removeListener(
      _alCambiarEnVivo,
    );
    _busqueda.dispose();
    super.dispose();
  }

  List<TareaDto> _ordenarFijadasPrimero(List<TareaDto> lista) {
    final fijadas = lista.where((t) => t.isFijada);
    final normales = lista.where((t) => !t.isFijada);
    return <TareaDto>[...fijadas, ...normales];
  }

  /// [silenciosa]: sin indicador ni error; la lista se queda como está hasta
  /// que llega la respuesta.
  Future<void> _cargar({bool silenciosa = false}) async {
    final turno = _turnos.pedir(silenciosa: silenciosa);
    final turnoSecundario = _turnosSecundarios.pedir(silenciosa: true);
    if (!silenciosa) {
      setState(() {
        _isCargando = true;
        _mensajeError = null;
      });
    }
    try {
      final pagina = await widget.tareasApi.obtenerTodos(
        limite: _enLista ? 25 : _limiteTodas,
        busqueda: _busquedaEnviada,
        estado: _enLista ? _filtroEstado : null,
        orden: _enLista ? _orden : null,
        asignadas: _soloAsignadas,
        fijada: _soloFijadas ? true : null,
        organizacionId: widget.organizacionId,
        equipoId: widget.equipoId,
        proyectoId: widget.proyectoId,
      );
      if (mounted && _turnos.aceptar(turno)) {
        setState(() {
          _tareas = _ordenarFijadasPrimero(pagina.datos);
          _totalElementos = pagina.totalElementos;
          _seleccionadas.retainAll(_tareas.map((t) => t.id));
          _mensajeError = null;
        });
      }
      final cache = _contextoCache;
      if (cache != null && widget.organizacionId == null) {
        final mapa = await cache.resolverParaTareas(pagina.datos);
        if (mounted && _turnosSecundarios.aceptar(turnoSecundario)) {
          setState(() => _ubicaciones = mapa);
        }
      }
    } catch (_) {
      if (mounted && !silenciosa && _turnos.aceptar(turno)) {
        setState(() => _mensajeError = 'No se pudieron cargar las tareas.');
      }
    } finally {
      if (mounted && !silenciosa) setState(() => _isCargando = false);
    }
  }

  Future<void> _recargarSi(Future<bool> cambio) async {
    if (await cambio) await _cargar();
  }

  Future<void> _crearTarea() async {
    final orgApi = widget.organizacionesApi;
    if (widget.organizacionId != null || orgApi == null) {
      await _recargarSi(_acciones.crear(context));
      return;
    }
    final destino = await mostrarSelectorDestinoTarea(
      context,
      organizacionesApi: orgApi,
      usuarioId: widget.sesionStore.usuario?.id,
    );
    if (destino == null || !mounted) return;
    await _recargarSi(_acciones.crearEnDestino(context, destino));
  }

  void _cambiarVista(VistaTareas vista) {
    final clave = _claveVista;
    if (clave != null) {
      unawaited(
        SharedPreferences.getInstance().then(
          (p) => p.setString(clave, vista.name),
        ),
      );
    }
    setState(() {
      _vista = vista;
      _seleccionadas.clear();
    });
    _cargar();
  }

  void _alternarSeleccion(int id) {
    setState(() {
      if (!_seleccionadas.remove(id)) _seleccionadas.add(id);
    });
  }

  Future<void> _loteEstado(EstadoTarea estado) async {
    final ids = _seleccionadas.toList(growable: false);
    setState(() => _aplicandoLote = true);
    final ok = await ejecutarConAviso(
      context,
      () => widget.tareasApi.aplicarLoteEstado(ids, estado),
      error: 'No se pudieron actualizar las tareas.',
      exito: 'Estado actualizado en ${ids.length} tareas.',
    );
    if (!mounted) return;
    setState(() {
      _aplicandoLote = false;
      if (ok) _seleccionadas.clear();
    });
    if (ok) await _cargar();
  }

  Future<void> _lotePrioridad(PrioridadTarea prioridad) async {
    final ids = _seleccionadas.toList(growable: false);
    setState(() => _aplicandoLote = true);
    final ok = await ejecutarConAviso(
      context,
      () => widget.tareasApi.aplicarLotePrioridad(ids, prioridad),
      error: 'No se pudo cambiar la prioridad.',
      exito: 'Prioridad actualizada en ${ids.length} tareas.',
    );
    if (!mounted) return;
    setState(() {
      _aplicandoLote = false;
      if (ok) _seleccionadas.clear();
    });
    if (ok) await _cargar();
  }

  Future<void> _loteEliminar() async {
    final ids = _seleccionadas.toList(growable: false);
    final confirmarOk = await confirmar(
      context,
      titulo: '¿Eliminar ${ids.length} tareas?',
      mensaje: 'Las tareas seleccionadas se enviarán a la papelera.',
      accion: 'Eliminar',
    );
    if (!confirmarOk || !mounted) return;
    setState(() => _aplicandoLote = true);
    final ok = await ejecutarConAviso(
      context,
      () => widget.tareasApi.eliminarLote(ids),
      error: 'No se pudieron eliminar las tareas.',
      exito: '${ids.length} tareas eliminadas.',
    );
    if (!mounted) return;
    setState(() {
      _aplicandoLote = false;
      if (ok) _seleccionadas.clear();
    });
    if (ok) await _cargar();
  }

  Widget _filtros() {
    return BarraFiltros(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      children: <Widget>[
        if (_enLista) ...<Widget>[
          FiltroDesplegable<EstadoTarea>(
            titulo: 'Estado',
            textoTodos: 'Todos los estados',
            opciones: {for (final e in EstadoTarea.values) e: e.etiqueta},
            valor: _filtroEstado,
            onChanged: (estado) {
              setState(() => _filtroEstado = estado);
              _cargar();
            },
          ),
          FiltroDesplegable<OrdenTareas>(
            titulo: 'Ordenar',
            textoTodos: OrdenTareas.vencimiento.etiqueta,
            icono: LucideIcons.arrowUpDown,
            opciones: const <OrdenTareas, String>{
              OrdenTareas.vencimientoDesc: 'Vencimiento más lejano',
              OrdenTareas.recientes: 'Más recientes',
              OrdenTareas.antiguas: 'Más antiguas',
            },
            valor: _orden,
            onChanged: (orden) {
              setState(() => _orden = orden);
              _cargar();
            },
          ),
        ],
        FilterChip(
          avatar: const Icon(LucideIcons.pin, size: 15),
          label: const Text('Fijadas'),
          selected: _soloFijadas,
          onSelected: (v) {
            setState(() => _soloFijadas = v);
            _cargar();
          },
        ),
        FilterChip(
          label: const Text('Asignadas a mí'),
          selected: _soloAsignadas,
          onSelected: (v) {
            setState(() => _soloAsignadas = v);
            _cargar();
          },
        ),
      ],
    );
  }

  Widget _cabeceraControles() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        if (widget.encabezadoExtra != null) widget.encabezadoExtra!,
        if (!widget.mostrarAppBar)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: SizedBox(
              width: double.infinity,
              child: SegmentedButton<VistaTareas>(
                showSelectedIcon: false,
                segments: <ButtonSegment<VistaTareas>>[
                  for (final v in VistaTareas.values)
                    ButtonSegment<VistaTareas>(
                      value: v,
                      label: Text(v.etiqueta, maxLines: 1),
                    ),
                ],
                selected: <VistaTareas>{_vista},
                onSelectionChanged: (s) => _cambiarVista(s.first),
              ),
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
          child: SearchBar(
            controller: _busqueda,
            hintText: 'Buscar tarea',
            leading: Icon(
              LucideIcons.search,
              size: 18,
              color: context.colores.tintaTenue,
            ),
            textInputAction: TextInputAction.search,
            onSubmitted: (texto) {
              _busquedaEnviada = texto;
              _cargar();
            },
          ),
        ),
        _filtros(),
        const SizedBox(height: 12),
        avisoPendientes(
          cola: widget.tareasApi.cola,
          usuarioId: widget.sesionStore.usuario?.id,
          entidad: widget.organizacionId == null
              ? TipoEntidadOffline.tarea
              : null,
          conectividad: widget.tareasApi.conectividad,
          sincronizador: widget.sincronizador,
          onSincronizado: _cargar,
        ),
      ],
    );
  }

  List<Widget> _listaAgrupada(bool puedeActualizar) {
    final fijadas = _tareas.where((t) => t.isFijada).toList(growable: false);
    final resto = _tareas.where((t) => !t.isFijada).toList(growable: false);

    final saleAlCompletar =
        _filtroEstado == EstadoTarea.pendiente ||
        _filtroEstado == EstadoTarea.enProgreso;

    final uid = widget.sesionStore.usuario?.id;
    Widget fila(TareaDto tarea) => TareaFila(
      key: ValueKey<int>(tarea.id),
      tarea: tarea,
      yoId: uid,
      ubicacion: widget.organizacionId == null ? _ubicaciones[tarea.id] : null,
      puedeActualizar: puedeActualizar,
      modoSeleccion: _enModoSeleccion,
      seleccionada: _seleccionadas.contains(tarea.id),
      animarSalida: saleAlCompletar,
      pendienteSync:
          uid != null &&
          (widget.tareasApi.cola?.esPendiente(
                uid,
                TipoEntidadOffline.tarea,
                tarea.id,
              ) ??
              false),
      onLongPress:
          (puedeActualizar || widget.sesionStore.puede('tareas:eliminar'))
          ? () => _alternarSeleccion(tarea.id)
          : null,
      onTap: _enModoSeleccion
          ? () => _alternarSeleccion(tarea.id)
          : () => _recargarSi(
              _acciones.abrirDetalle(
                context,
                tarea,
                ubicacion: widget.organizacionId == null
                    ? _ubicaciones[tarea.id]
                    : null,
              ),
            ),
      onAlternarCompletada: () =>
          _recargarSi(_acciones.alternarCompletada(context, tarea)),
      onAlternarFijada: () =>
          _recargarSi(_acciones.alternarFijada(context, tarea)),
    );

    if (fijadas.isEmpty || resto.isEmpty) {
      return <Widget>[
        TarjetaSeccion(
          titulo: fijadas.isNotEmpty ? 'Fijadas' : null,
          contador: fijadas.isNotEmpty ? fijadas.length : null,
          colorTitulo: fijadas.isNotEmpty ? context.colores.indigoMarca : null,
          divisorIndent: 16,
          children: <Widget>[for (final t in _tareas) fila(t)],
        ),
      ];
    }

    return <Widget>[
      TarjetaSeccion(
        titulo: 'Fijadas',
        contador: fijadas.length,
        colorTitulo: context.colores.indigoMarca,
        divisorIndent: 16,
        children: <Widget>[for (final t in fijadas) fila(t)],
      ),
      const SizedBox(height: 18),
      TarjetaSeccion(
        titulo: 'Tareas',
        contador: resto.length,
        divisorIndent: 16,
        children: <Widget>[for (final t in resto) fila(t)],
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final puedeActualizar = widget.sesionStore.puede('tareas:actualizar');
    final permiteCrear =
        (widget.puedeCrear ?? true) && widget.sesionStore.puede('tareas:crear');
    final heroSuffix =
        widget.proyectoId ?? widget.equipoId ?? widget.organizacionId ?? 0;

    return Scaffold(
      appBar: widget.mostrarAppBar
          ? AppBar(
              title: const Text('Tareas'),
              actions: <Widget>[
                IconButton(
                  tooltip: _enTablero ? 'Vista de lista' : 'Vista de tablero',
                  icon: Icon(
                    _enTablero ? LucideIcons.list : LucideIcons.columns3,
                  ),
                  onPressed: () => _cambiarVista(
                    _enTablero ? VistaTareas.lista : VistaTareas.tablero,
                  ),
                ),
                IconButton(
                  tooltip: 'Calendario',
                  icon: const Icon(LucideIcons.calendar),
                  onPressed: () => context.push('/calendario'),
                ),
              ],
            )
          : null,
      floatingActionButton: permiteCrear && !_enModoSeleccion
          ? FloatingActionButton(
              heroTag: 'fab-tareas-$heroSuffix',
              tooltip: 'Nueva tarea',
              onPressed: _crearTarea,
              child: const Icon(LucideIcons.plus),
            )
          : null,
      bottomNavigationBar: _enModoSeleccion
          ? BarraLoteTareas(
              cantidad: _seleccionadas.length,
              ocupado: _aplicandoLote,
              puedeActualizar: puedeActualizar,
              puedeEliminar: widget.sesionStore.puede('tareas:eliminar'),
              onCambiarEstado: _loteEstado,
              onCambiarPrioridad: _lotePrioridad,
              onEliminar: _loteEliminar,
              onCancelar: () => setState(() => _seleccionadas.clear()),
            )
          : null,
      body: _enTablero
          ? Column(
              children: <Widget>[
                _cabeceraControles(),
                Expanded(
                  child: _isCargando
                      ? const EstadoCargando()
                      : _mensajeError != null
                      ? EstadoError(
                          mensaje: _mensajeError!,
                          onReintentar: _cargar,
                        )
                      : TableroTareas(
                          tareas: _tareas,
                          puedeActualizar: puedeActualizar,
                          totalElementos: _totalElementos,
                          onAbrir: (tarea) => _recargarSi(
                            _acciones.abrirDetalle(context, tarea),
                          ),
                          onMoverEstado: (tarea, estado) => _recargarSi(
                            _acciones.cambiarEstado(context, tarea, estado),
                          ),
                          onAlternarFijada: (tarea) => _recargarSi(
                            _acciones.alternarFijada(context, tarea),
                          ),
                        ),
                ),
              ],
            )
          : RefreshIndicator(
              onRefresh: _cargar,
              child: ListView(
                padding: const EdgeInsets.only(bottom: 104),
                children: <Widget>[
                  _cabeceraControles(),
                  if (_isCargando)
                    const EstadoCargando()
                  else if (_mensajeError != null)
                    EstadoError(mensaje: _mensajeError!, onReintentar: _cargar)
                  else if (_vista == VistaTareas.calendario) ...<Widget>[
                    if (_totalElementos > _tareas.length)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                        child: Text(
                          'Se muestran ${_tareas.length} de $_totalElementos tareas. Usa la búsqueda para ver el resto.',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ),
                    CalendarioTareas(
                      tareas: _tareas,
                      onAbrir: (tarea) =>
                          _recargarSi(_acciones.abrirDetalle(context, tarea)),
                    ),
                  ] else if (_tareas.isEmpty)
                    const EstadoVacio(
                      icono: LucideIcons.circleCheck,
                      titulo: 'Sin tareas',
                      mensaje: 'No hay tareas que coincidan con los filtros.',
                    )
                  else
                    ..._listaAgrupada(puedeActualizar),
                ],
              ),
            ),
    );
  }
}
