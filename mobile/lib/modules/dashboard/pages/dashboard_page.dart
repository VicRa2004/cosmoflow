import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/auth/sesion_store.dart';
import '../../../core/offline/sincronizador_offline.dart';
import '../../../core/tiempo_real/eventos_en_vivo.dart';
import '../../../core/tiempo_real/turnos.dart';
import '../../notificaciones/api/notificaciones_api.dart';
import '../../notificaciones/widgets/boton_notificaciones.dart';
import '../../organizaciones/api/organizaciones_api.dart';
import '../../organizaciones/models/organizacion_models.dart';
import '../../organizaciones/services/contexto_organizacion_cache.dart';
import '../../tags/api/tags_api.dart';
import '../../tags/models/tag_model.dart';
import '../../tareas/acciones_tarea.dart';
import '../../tareas/api/tareas_api.dart';
import '../../tareas/models/tarea_model.dart';
import '../../tareas/widgets/selector_destino_tarea_sheet.dart';
import '../models/filtros_pendientes.dart';
import '../widgets/barra_filtros_pendientes.dart';
import '../widgets/pendientes_lista.dart';

/// Portada `/dashboard` («Pendientes»): separada en Por hacer, Por revisar,
/// Esperando revisión y Todas (paridad con la web).
class DashboardPage extends StatefulWidget {
  const DashboardPage({
    super.key,
    required this.sesionStore,
    required this.tareasApi,
    this.organizacionesApi,
    this.notificacionesApi,
    this.sincronizador,
    this.cargarAlIniciar = true,
  });

  final SesionStore sesionStore;
  final TareasApi tareasApi;
  final OrganizacionesApi? organizacionesApi;
  final NotificacionesApi? notificacionesApi;
  final SincronizadorOffline? sincronizador;
  final bool cargarAlIniciar;

  @override
  State<DashboardPage> createState() => _DashboardPageState();
}

class _DashboardPageState extends State<DashboardPage> {
  late final _acciones = AccionesTarea(
    sesionStore: widget.sesionStore,
    tareasApi: widget.tareasApi,
  );
  late final ContextoOrganizacionCache? _contextoCache =
      widget.organizacionesApi == null
      ? null
      : ContextoOrganizacionCache(organizacionesApi: widget.organizacionesApi!);
  late final TagsApi _tagsApi = TagsApi(apiClient: widget.tareasApi.apiClient);
  FiltrosPendientes _filtros = const FiltrosPendientes();
  Map<String, String> _opcionesDestino = const <String, String>{};
  List<TagDto> _tagsPersonales = const <TagDto>[];
  Map<int, List<TagDto>> _tagsPorOrg = const <int, List<TagDto>>{};
  Map<int, String> _nombresOrg = const <int, String>{};
  List<TareaDto> _porHacer = const <TareaDto>[];
  List<TareaDto> _porRevisar = const <TareaDto>[];
  List<TareaDto> _esperando = const <TareaDto>[];
  List<TareaDto> _todas = const <TareaDto>[];
  Map<int, UbicacionTarea> _ubicaciones = const <int, UbicacionTarea>{};
  Map<int, List<String>> _responsables = const <int, List<String>>{};
  int _totalPorHacer = 0;
  int _totalPorRevisar = 0;
  int _totalEsperando = 0;
  int _totalTodas = 0;
  bool _isCargando = false;
  String? _mensajeError;
  bool _estabaSincronizando = false;

  final _turnos = Turnos();
  final _turnosSecundarios = Turnos();

  @override
  void initState() {
    super.initState();
    _estabaSincronizando = widget.sincronizador?.sincronizando ?? false;
    widget.sincronizador?.addListener(_alCambiarSincronizador);
    EventosEnVivo.cambios[RecursoEnVivo.tareas]!.addListener(_alCambiarEnVivo);
    if (widget.cargarAlIniciar) {
      _cargar();
      _cargarOpcionesFiltros();
    }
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
    super.dispose();
  }

  Map<int, String> get _opcionesTags {
    final orgSeleccionada = _filtros.organizacionSeleccionadaId;
    if (orgSeleccionada != null) {
      final deOrg = _tagsPorOrg[orgSeleccionada] ?? const <TagDto>[];
      return <int, String>{for (final t in deOrg) t.id: t.nombre};
    }
    final mapa = <int, String>{for (final t in _tagsPersonales) t.id: t.nombre};
    if (_filtros.tipo == TipoDestinoPendientes.personal) return mapa;
    for (final entry in _tagsPorOrg.entries) {
      final prefijo = _nombresOrg[entry.key];
      for (final t in entry.value) {
        mapa[t.id] = prefijo == null ? t.nombre : '$prefijo · ${t.nombre}';
      }
    }
    return mapa;
  }

  Future<void> _cargarOpcionesFiltros() async {
    try {
      final personales = await _tagsApi
          .obtenerTodos(limite: 100)
          .then((p) => p.datos)
          .catchError((_) => const <TagDto>[]);
      if (mounted) {
        setState(() => _tagsPersonales = personales);
      }

      final orgApi = widget.organizacionesApi;
      if (orgApi == null) return;

      final orgs = await orgApi
          .obtenerTodas(pagina: 1, limite: 10, orden: 'recientes')
          .then((p) => p.datos)
          .catchError((_) => const <OrganizacionDto>[]);
      final yo = widget.sesionStore.usuario?.id;
      final destinos = <String, String>{};
      final tagsOrg = <int, List<TagDto>>{};
      final nombresOrg = <int, String>{};

      await Future.wait(
        orgs.map((org) async {
          nombresOrg[org.id] = org.nombre;
          final res = await Future.wait<dynamic>(<Future<dynamic>>[
            orgApi
                .obtenerEquipos(org.id)
                .catchError((_) => const <EquipoDto>[]),
            orgApi
                .obtenerProyectos(org.id)
                .catchError((_) => const <ProyectoDto>[]),
            _tagsApi
                .obtenerTodos(limite: 100, organizacionId: org.id)
                .then((p) => p.datos)
                .catchError((_) => const <TagDto>[]),
          ]);
          final equipos = (res[0] as List<EquipoDto>)
              .where(
                (e) => yo == null || e.miembros.any((m) => m.usuarioId == yo),
              )
              .toList(growable: false);
          final equipoIds = equipos.map((e) => e.id).toSet();
          final proyectos = (res[1] as List<ProyectoDto>)
              .where(
                (p) =>
                    (yo != null && p.integranteIds.contains(yo)) ||
                    p.equipoIds.any(equipoIds.contains),
              )
              .toList(growable: false);
          tagsOrg[org.id] = res[2] as List<TagDto>;

          destinos['o:${org.id}'] = '${org.nombre} · organización';
          for (final eq in equipos) {
            destinos['e:${org.id}:${eq.id}'] =
                '${org.nombre} · Equipo: ${eq.nombre}';
          }
          for (final pr in proyectos) {
            destinos['p:${org.id}:${pr.id}'] =
                '${org.nombre} · Proyecto: ${pr.nombre}';
          }
        }),
      );

      if (mounted) {
        setState(() {
          _opcionesDestino = destinos;
          _tagsPorOrg = tagsOrg;
          _nombresOrg = nombresOrg;
        });
      }
    } catch (_) {
      // Opciones auxiliares opcionales: si fallan en caché/tests, no bloquean Pendientes.
    }
  }

  Future<void> _aplicarFiltros(FiltrosPendientes nuevos) async {
    setState(() => _filtros = nuevos);
    await _cargar();
  }

  Future<void> _cargar({bool silenciosa = false}) async {
    final turno = _turnos.pedir(silenciosa: silenciosa);
    final turnoSecundario = _turnosSecundarios.pedir(silenciosa: true);
    final primeraCarga =
        _porHacer.isEmpty &&
        _porRevisar.isEmpty &&
        _esperando.isEmpty &&
        _todas.isEmpty &&
        !_filtros.hayFiltrosActivos;
    if (!silenciosa) {
      setState(() {
        _isCargando = primeraCarga;
        _mensajeError = null;
      });
    }
    final venceDesde = _filtros.venceDesdeApi();
    final venceHasta = _filtros.venceHastaApi();
    final sinFecha = _filtros.sinFechaApi;
    final tipo = _filtros.tipo?.valorApi;
    final organizacionId = _filtros.organizacionIdApi;
    final equipoId = _filtros.equipoIdApi;
    final proyectoId = _filtros.proyectoIdApi;
    final prioridad = _filtros.prioridad;
    final estado = _filtros.estado;
    final tagId = _filtros.tagId;
    try {
      final resultados = await Future.wait<PaginaTareas>(<Future<PaginaTareas>>[
        widget.tareasApi.obtenerPendientes(
          pagina: 1,
          limite: 20,
          sinRevision: true,
          venceDesde: venceDesde,
          venceHasta: venceHasta,
          sinFecha: sinFecha,
          tipo: tipo,
          organizacionId: organizacionId,
          equipoId: equipoId,
          proyectoId: proyectoId,
          prioridad: prioridad,
          estado: estado,
          tagId: tagId,
        ),
        widget.tareasApi.obtenerPorRevisar(pagina: 1, limite: 20),
        widget.tareasApi.obtenerEsperandoRevision(pagina: 1, limite: 20),
        widget.tareasApi.obtenerPendientes(
          pagina: 1,
          limite: 20,
          sinRevision: true,
          todas: true,
          venceDesde: venceDesde,
          venceHasta: venceHasta,
          sinFecha: sinFecha,
          tipo: tipo,
          organizacionId: organizacionId,
          equipoId: equipoId,
          proyectoId: proyectoId,
          prioridad: prioridad,
          estado: estado,
          tagId: tagId,
        ),
      ]);
      if (mounted && _turnos.aceptar(turno)) {
        setState(() {
          _mensajeError = null;
          _porHacer = resultados[0].datos;
          _totalPorHacer = resultados[0].totalElementos;
          _porRevisar = resultados[1].datos;
          _totalPorRevisar = resultados[1].totalElementos;
          _esperando = resultados[2].datos;
          _totalEsperando = resultados[2].totalElementos;
          _todas = resultados[3].datos;
          _totalTodas = resultados[3].totalElementos;
        });
      }
      final cache = _contextoCache;
      if (cache != null) {
        final todas = <TareaDto>[
          ...resultados[0].datos,
          ...resultados[1].datos,
          ...resultados[2].datos,
          ...resultados[3].datos,
        ];
        final enRevision = <TareaDto>[
          ...resultados[1].datos,
          ...resultados[2].datos,
        ];
        final mapa = await cache.resolverParaTareas(todas);
        final mapaResponsables = await cache.resolverResponsablesParaTareas(
          enRevision,
        );
        if (mounted && _turnosSecundarios.aceptar(turnoSecundario)) {
          setState(() {
            _ubicaciones = mapa;
            _responsables = mapaResponsables;
          });
        }
      }
    } catch (_) {
      if (mounted && !silenciosa && _turnos.aceptar(turno)) {
        setState(
          () => _mensajeError = 'No se pudieron cargar las tareas pendientes.',
        );
      }
    } finally {
      if (mounted && !silenciosa) setState(() => _isCargando = false);
    }
  }

  Future<void> _crearTarea() async {
    final orgApi = widget.organizacionesApi;
    if (orgApi == null) {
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

  Future<void> _recargarSi(Future<bool> cambio) async {
    if (await cambio) await _cargar();
  }

  Future<void> _completarConDeshacer(TareaDto tarea) async {
    final previas = _porHacer;
    final totalPrevio = _totalPorHacer;
    final estadoPrevio = tarea.estado;
    final yoId = widget.sesionStore.usuario?.id;
    final esEntrega = tarea.debeEntregarsePara(yoId);

    _turnos.descartar();
    setState(() {
      _porHacer = _porHacer
          .where((t) => t.id != tarea.id)
          .toList(growable: false);
      if (_totalPorHacer > 0) _totalPorHacer -= 1;
    });

    try {
      final actualizada = await widget.tareasApi.alternarCompletada(tarea);
      if (!mounted) return;
      final enviadaARevision =
          esEntrega || actualizada.estado == EstadoTarea.enRevision;
      if (enviadaARevision) {
        await _cargar();
        if (!mounted) return;
      }
      final messenger = ScaffoldMessenger.of(context);
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            enviadaARevision
                ? '«${tarea.titulo}» enviada a revisión'
                : '«${tarea.titulo}» completada',
          ),
          action: SnackBarAction(
            label: 'Deshacer',
            onPressed: () async {
              try {
                await widget.tareasApi.cambiarEstado(tarea.id, estadoPrevio);
                if (mounted) await _cargar();
              } catch (_) {
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('No se pudo deshacer el cambio.'),
                    ),
                  );
                }
              }
            },
          ),
        ),
      );
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _porHacer = previas;
        _totalPorHacer = totalPrevio;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            esEntrega
                ? 'No se pudo entregar la tarea.'
                : 'No se pudo completar la tarea.',
          ),
        ),
      );
    }
  }

  /// Desde «Todas»: mismo flujo con deshacer, y recarga para quitarla de esta lista.
  Future<void> _completarDesdeTodas(TareaDto tarea) async {
    await _completarConDeshacer(tarea);
    if (mounted) await _cargar();
  }

  Future<void> _revisarTarea(TareaDto tarea, EstadoTarea nuevoEstado) async {
    try {
      await widget.tareasApi.cambiarEstado(tarea.id, nuevoEstado);
      if (!mounted) return;
      final messenger = ScaffoldMessenger.of(context);
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            nuevoEstado == EstadoTarea.completada
                ? '«${tarea.titulo}» aprobada'
                : '«${tarea.titulo}» devuelta',
          ),
        ),
      );
      await _cargar();
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No se pudo actualizar la revisión.')),
      );
    }
  }

  String _conTotal(String etiqueta, int total) =>
      total > 0 ? '$etiqueta ($total)' : etiqueta;

  @override
  Widget build(BuildContext context) {
    final nombre = widget.sesionStore.usuario?.nombre ?? '';
    final yoId = widget.sesionStore.usuario?.id;
    final puedeActualizar = widget.sesionStore.puede('tareas:actualizar');
    final saludo = nombre.isEmpty ? 'Hola' : 'Hola, $nombre';

    final puedeBuscar =
        widget.sesionStore.puede('tareas:leer') ||
        widget.sesionStore.puede('notas:leer') ||
        widget.sesionStore.puede('organizaciones:leer');

    void abrirTarea(TareaDto tarea) {
      _recargarSi(
        _acciones.abrirDetalle(
          context,
          tarea,
          ubicacion: _ubicaciones[tarea.id],
        ),
      );
    }

    void alternarFijada(TareaDto tarea) {
      _recargarSi(_acciones.alternarFijada(context, tarea));
    }

    return DefaultTabController(
      length: 4,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Pendientes'),
          actions: <Widget>[
            if (puedeBuscar)
              IconButton(
                tooltip: 'Buscar',
                icon: const Icon(LucideIcons.search),
                onPressed: () => context.push('/buscar'),
              ),
            if (widget.notificacionesApi != null)
              BotonNotificaciones(
                notificacionesApi: widget.notificacionesApi!,
                cargarAlIniciar: widget.cargarAlIniciar,
              ),
          ],
          bottom: TabBar(
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: <Tab>[
              Tab(text: _conTotal('Por hacer', _totalPorHacer)),
              Tab(text: _conTotal('Por revisar', _totalPorRevisar)),
              Tab(text: _conTotal('Esperando revisión', _totalEsperando)),
              const Tab(text: 'Todas'),
            ],
          ),
        ),
        floatingActionButton: widget.sesionStore.puede('tareas:crear')
            ? FloatingActionButton.extended(
                onPressed: _crearTarea,
                icon: const Icon(LucideIcons.plus, size: 20),
                label: const Text('Nueva tarea'),
              )
            : null,
        body: TabBarView(
          children: <Widget>[
            ListaPorHacer(
              saludo: saludo,
              total: _totalPorHacer,
              tareas: _porHacer,
              ubicaciones: _ubicaciones,
              cargando: _isCargando,
              mensajeError: _mensajeError,
              puedeActualizar: puedeActualizar,
              yoId: yoId,
              cola: widget.tareasApi.cola,
              conectividad: widget.tareasApi.conectividad,
              sincronizador: widget.sincronizador,
              barraFiltros: BarraFiltrosPendientes(
                filtros: _filtros,
                opcionesDestino: _opcionesDestino,
                opcionesTags: _opcionesTags,
                onCambio: _aplicarFiltros,
                onLimpiar: () => _aplicarFiltros(_filtros.limpiar()),
              ),
              hayFiltrosActivos: _filtros.hayFiltrosActivos,
              onLimpiarFiltros: () => _aplicarFiltros(_filtros.limpiar()),
              onRecargar: _cargar,
              onAbrir: abrirTarea,
              onAlternarCompletada: _completarConDeshacer,
              onAlternarFijada: alternarFijada,
            ),
            ListaRevision(
              tareas: _porRevisar,
              ubicaciones: _ubicaciones,
              responsables: _responsables,
              cargando: _isCargando,
              mensajeError: _mensajeError,
              puedeActualizar: puedeActualizar,
              yoId: yoId,
              iconoVacio: LucideIcons.clipboardCheck,
              tituloVacio: 'Nada por revisar',
              mensajeVacio: 'Cuando te entreguen una tarea que revisas tú, aparecerá aquí.',
              onRecargar: _cargar,
              onAbrir: abrirTarea,
              onAlternarFijada: alternarFijada,
              onAprobar: (t) => _revisarTarea(t, EstadoTarea.completada),
              onDevolver: (t) => _revisarTarea(t, EstadoTarea.enProgreso),
            ),
            ListaRevision(
              tareas: _esperando,
              ubicaciones: _ubicaciones,
              responsables: _responsables,
              cargando: _isCargando,
              mensajeError: _mensajeError,
              puedeActualizar: puedeActualizar,
              yoId: yoId,
              iconoVacio: LucideIcons.hourglass,
              tituloVacio: 'Nada esperando revisión',
              mensajeVacio: 'Las tareas de equipo o proyecto que entregues aparecerán aquí hasta que las revisen.',
              onRecargar: _cargar,
              onAbrir: abrirTarea,
              onAlternarFijada: alternarFijada,
            ),
            ListaPorHacer(
              saludo: 'Todas',
              total: _totalTodas,
              tareas: _todas,
              ubicaciones: _ubicaciones,
              cargando: _isCargando,
              mensajeError: _mensajeError,
              puedeActualizar: puedeActualizar,
              yoId: yoId,
              cola: widget.tareasApi.cola,
              conectividad: widget.tareasApi.conectividad,
              sincronizador: widget.sincronizador,
              barraFiltros: BarraFiltrosPendientes(
                filtros: _filtros,
                opcionesDestino: _opcionesDestino,
                opcionesTags: _opcionesTags,
                onCambio: _aplicarFiltros,
                onLimpiar: () => _aplicarFiltros(_filtros.limpiar()),
              ),
              hayFiltrosActivos: _filtros.hayFiltrosActivos,
              onLimpiarFiltros: () => _aplicarFiltros(_filtros.limpiar()),
              onRecargar: _cargar,
              onAbrir: abrirTarea,
              onAlternarCompletada: _completarDesdeTodas,
              onAlternarFijada: alternarFijada,
              tituloVacio: 'Nada abierto',
              mensajeVacio: 'Aquí aparecen las tareas abiertas de tus organizaciones, equipos y proyectos.',
            ),
          ],
        ),
      ),
    );
  }
}
