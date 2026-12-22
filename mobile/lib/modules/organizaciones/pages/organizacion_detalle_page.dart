import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/auth/sesion_store.dart';
import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/theme/tema_app.dart';
import '../../../core/widgets/avisos.dart';
import '../../../core/widgets/confirmar.dart';
import '../../../core/widgets/estados.dart';
import '../../plantillas/api/plantillas_api.dart';
import '../../plantillas/pages/plantillas_page.dart';
import '../../tags/api/tags_api.dart';
import '../../tags/models/tag_model.dart';
import '../../tags/pages/tags_page.dart';
import '../../tareas/api/tareas_api.dart';
import '../../tareas/pages/tareas_page.dart';
import '../api/organizaciones_api.dart';
import '../models/organizacion_models.dart';
import '../widgets/ajustes_organizacion_tab.dart';
import '../../metricas/widgets/vista_metricas.dart';
import '../widgets/lista_miembros_organizacion.dart';
import '../widgets/lista_roles_organizacion.dart';
import '../widgets/listas_organizacion.dart';
import '../widgets/resumen_organizacion_tab.dart';
import '../widgets/organizacion_card.dart';
import '../widgets/selector_color.dart';
import 'equipo_detalle_page.dart';
import 'equipo_editor_page.dart';
import 'proyecto_detalle_page.dart';
import 'proyecto_editor_page.dart';

/// Vista `/organizaciones/:id` con cabecera de marca, pestañas en píldora y
/// tarjetas modernas de Proyectos, Equipos, Miembros, Tareas, Estadísticas,
/// Tags, Plantillas y (según permisos) Roles y Ajustes.
class OrganizacionDetallePage extends StatefulWidget {
  const OrganizacionDetallePage({
    super.key,
    required this.id,
    required this.sesionStore,
    required this.organizacionesApi,
    required this.tareasApi,
    required this.tagsApi,
    this.plantillasApi,
    this.organizacion,
    this.cargarAlIniciar = true,
  });

  final int id;
  final SesionStore sesionStore;
  final OrganizacionesApi organizacionesApi;
  final TareasApi tareasApi;
  final TagsApi tagsApi;
  final PlantillasApi? plantillasApi;
  final OrganizacionDto? organizacion;
  final bool cargarAlIniciar;

  @override
  State<OrganizacionDetallePage> createState() =>
      _OrganizacionDetallePageState();
}

class _OrganizacionDetallePageState extends State<OrganizacionDetallePage> {
  late OrganizacionDto? _organizacion = widget.organizacion;
  List<ProyectoDto> _proyectos = const <ProyectoDto>[];
  List<EquipoDto> _equipos = const <EquipoDto>[];
  List<MiembroDto> _miembros = const <MiembroDto>[];
  List<InvitacionDto> _invitaciones = const <InvitacionDto>[];
  List<RolOrganizacionDto> _roles = const <RolOrganizacionDto>[];
  List<TagDto> _tags = const <TagDto>[];
  List<int> _fijados = const <int>[];
  bool _isCargando = false;
  String? _mensajeError;

  @override
  void initState() {
    super.initState();
    if (widget.cargarAlIniciar) _cargar();
  }

  Future<void> _cargar() async {
    setState(() {
      _isCargando = true;
      _mensajeError = null;
    });
    try {
      final res = await Future.wait<dynamic>(<Future<dynamic>>[
        widget.organizacionesApi.obtenerUna(widget.id),
        widget.organizacionesApi.obtenerProyectos(widget.id),
        widget.organizacionesApi.obtenerEquipos(widget.id),
        widget.organizacionesApi.obtenerMiembros(widget.id),
        widget.tagsApi.obtenerTodos(organizacionId: widget.id),
        // Sin los fijados la organización sigue siendo útil.
        widget.organizacionesApi.obtenerProyectosFijados().catchError(
          (_) => const <int, List<int>>{},
        ),
      ]);
      final org = res[0] as OrganizacionDto;
      final extras = await Future.wait<dynamic>(<Future<dynamic>>[
        if (org.puede('miembros:invitar'))
          widget.organizacionesApi.obtenerInvitaciones(widget.id)
        else
          Future<List<InvitacionDto>>.value(const <InvitacionDto>[]),
        if (org.puede('roles:gestionar'))
          widget.organizacionesApi.obtenerRoles(widget.id)
        else
          Future<List<RolOrganizacionDto>>.value(const <RolOrganizacionDto>[]),
      ]);
      if (!mounted) return;
      setState(() {
        _organizacion = org;
        _proyectos = res[1] as List<ProyectoDto>;
        _equipos = res[2] as List<EquipoDto>;
        _miembros = res[3] as List<MiembroDto>;
        _tags = (res[4] as PaginaTags).datos;
        _fijados = (res[5] as ProyectosFijados)[widget.id] ?? const <int>[];
        _invitaciones = extras[0] as List<InvitacionDto>;
        _roles = extras[1] as List<RolOrganizacionDto>;
      });
    } catch (_) {
      if (mounted) {
        setState(() => _mensajeError = 'No se pudo cargar la organización.');
      }
    } finally {
      if (mounted) setState(() => _isCargando = false);
    }
  }

  Future<void> _editarOrganizacion(OrganizacionDto org) async {
    final guardado = await context.push<bool>(
      '/organizaciones/${org.id}/editar',
      extra: org,
    );
    if (guardado == true && mounted) await _cargar();
  }

  Future<void> _eliminarOrganizacion(OrganizacionDto org) async {
    final ok = await confirmar(
      context,
      titulo: '¿Eliminar «${org.nombre}»?',
      mensaje: 'Ningún miembro podrá volver a verla. Solo se recupera desde la base de datos.',
      accion: 'Eliminar',
    );
    if (!ok || !mounted) return;
    final eliminado = await ejecutarConAviso(
      context,
      () => widget.organizacionesApi.eliminar(org.id),
      error: 'No se pudo eliminar la organización.',
      exito: 'Organización eliminada',
    );
    if (eliminado && mounted) context.pop(true);
  }

  Future<void> _crearProyecto() async {
    final creado = await context.push<bool>(
      '/organizaciones/${widget.id}/proyectos/nuevo',
      extra: ProyectoEditorArgs(equipos: _equipos, miembros: _miembros),
    );
    if (creado == true && mounted) await _cargar();
  }

  Future<void> _abrirProyecto(ProyectoDto proyecto) async {
    await context.push<bool>(
      '/organizaciones/${widget.id}/proyectos/${proyecto.id}',
      extra: ProyectoDetalleArgs(
        organizacion: _organizacion,
        proyecto: proyecto,
        miembros: _miembros,
        equipos: _equipos,
        tags: _tags,
      ),
    );
    if (mounted) await _cargar();
  }

  Future<void> _alternarFijado(ProyectoDto proyecto) => ejecutarConAviso(
    context,
    () async {
      final todos = await widget.organizacionesApi.alternarProyectoFijado(
        widget.id,
        proyecto.id,
      );
      if (mounted) setState(() => _fijados = todos[widget.id] ?? const <int>[]);
    },
    error: 'No se pudo cambiar el proyecto fijado.',
  );

  Future<void> _crearEquipo() async {
    final creado = await context.push<bool>(
      '/organizaciones/${widget.id}/equipos/nuevo',
      extra: EquipoEditorArgs(miembros: _miembros, tags: _tags),
    );
    if (creado == true && mounted) await _cargar();
  }

  Future<void> _abrirEquipo(EquipoDto equipo) async {
    await context.push<bool>(
      '/organizaciones/${widget.id}/equipos/${equipo.id}',
      extra: EquipoDetalleArgs(
        organizacion: _organizacion,
        equipo: equipo,
        miembros: _miembros,
        tags: _tags,
      ),
    );
    if (mounted) await _cargar();
  }

  Future<void> _crearRol() async {
    final creado = await context.push<bool>(
      '/organizaciones/${widget.id}/roles/nuevo',
    );
    if (creado == true && mounted) await _cargar();
  }

  Future<void> _editarRol(RolOrganizacionDto rol) async {
    final guardado = await context.push<bool>(
      '/organizaciones/${widget.id}/roles/${rol.id}/editar',
      extra: rol,
    );
    if (guardado == true && mounted) await _cargar();
  }

  String _resumenOrg() {
    final partes = <String>[
      if (_miembros.isNotEmpty)
        '${_miembros.length} ${_miembros.length == 1 ? 'miembro' : 'miembros'}',
      if (_proyectos.isNotEmpty)
        '${_proyectos.length} ${_proyectos.length == 1 ? 'proyecto' : 'proyectos'}',
      if (_equipos.isNotEmpty)
        '${_equipos.length} ${_equipos.length == 1 ? 'equipo' : 'equipos'}',
    ];
    return partes.join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final org = _organizacion;
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;

    if (org == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Organización')),
        body: _isCargando
            ? const EstadoCargando()
            : EstadoError(
                mensaje: _mensajeError ?? 'No se pudo cargar la organización.',
                onReintentar: _cargar,
              ),
      );
    }

    final colorBase = parsearColorHex(org.color) ?? colores.indigoMarca;
    final mostrarRoles = org.puede('roles:gestionar');
    final mostrarAjustes = org.puede('organizacion:editar') || org.isAdmin;
    final totalPestanas = 8 + (mostrarRoles ? 1 : 0) + (mostrarAjustes ? 1 : 0);
    final responsablesOrg = filtrarMiembrosDestino(miembros: _miembros);
    final plantillasApi =
        widget.plantillasApi ??
        PlantillasApi(apiClient: widget.organizacionesApi.apiClient);
    final resumen = _resumenOrg();

    return DefaultTabController(
      key: ValueKey<String>('tabs-$mostrarRoles-$mostrarAjustes'),
      length: totalPestanas,
      child: Scaffold(
        appBar: AppBar(
          leadingWidth: 58,
          leading: Padding(
            padding: const EdgeInsets.only(left: 12),
            child: Center(
              child: Material(
                color: colores.superficie,
                shape: CircleBorder(
                  side: BorderSide(color: colores.borde, width: 1),
                ),
                clipBehavior: Clip.antiAlias,
                child: IconButton(
                  tooltip: 'Volver',
                  visualDensity: VisualDensity.compact,
                  onPressed: () => Navigator.of(context).maybePop(),
                  icon: Icon(
                    LucideIcons.chevronLeft,
                    size: 20,
                    color: colores.tinta,
                  ),
                ),
              ),
            ),
          ),
          titleSpacing: 8,
          title: Row(
            children: <Widget>[
              AvatarDegradadoCirculo(
                nombre: org.nombre,
                avatarUrl: org.avatarUrl,
                colorBase: colorBase,
                tamano: 36,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      org.nombre,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    if (resumen.isNotEmpty)
                      Text(
                        resumen,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: textTheme.labelSmall?.copyWith(
                          color: colores.tintaTenue,
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
          actions: <Widget>[
            if (org.puede('organizacion:editar') || org.isAdmin)
              Padding(
                padding: const EdgeInsets.only(right: 12),
                child: Material(
                  color: colores.superficie,
                  shape: CircleBorder(
                    side: BorderSide(color: colores.borde, width: 1),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: IconButton(
                    tooltip: 'Editar organización',
                    visualDensity: VisualDensity.compact,
                    onPressed: () => _editarOrganizacion(org),
                    icon: Icon(
                      LucideIcons.settings,
                      size: 18,
                      color: colores.tintaSuave,
                    ),
                  ),
                ),
              ),
          ],
          bottom: PreferredSize(
            preferredSize: const Size.fromHeight(50),
            child: Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: TabBar(
                isScrollable: true,
                tabAlignment: TabAlignment.start,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                dividerColor: colores.borde,
                splashBorderRadius: BorderRadius.circular(
                  TemaApp.radioCompleto,
                ),
                overlayColor: WidgetStatePropertyAll<Color>(
                  colores.indigoMarca.withValues(alpha: 0.08),
                ),
                indicatorSize: TabBarIndicatorSize.tab,
                indicatorPadding: const EdgeInsets.symmetric(
                  horizontal: 2,
                  vertical: 4,
                ),
                indicator: BoxDecoration(
                  color: colores.indigoSuave,
                  borderRadius: BorderRadius.circular(TemaApp.radioCompleto),
                  border: Border.all(
                    color: colores.indigoMarca.withValues(alpha: 0.25),
                    width: 1,
                  ),
                ),
                labelColor: colores.indigoMarca,
                unselectedLabelColor: colores.tintaTenue,
                tabs: <Widget>[
                  const Tab(height: 38, text: 'Resumen'),
                  const Tab(height: 38, text: 'Proyectos'),
                  const Tab(height: 38, text: 'Tareas'),
                  const Tab(height: 38, text: 'Equipos'),
                  const Tab(height: 38, text: 'Métricas'),
                  const Tab(height: 38, text: 'Miembros'),
                  const Tab(height: 38, text: 'Tags'),
                  const Tab(height: 38, text: 'Plantillas'),
                  if (mostrarRoles) const Tab(height: 38, text: 'Roles'),
                  if (mostrarAjustes) const Tab(height: 38, text: 'Ajustes'),
                ],
              ),
            ),
          ),
        ),
        body: _isCargando && _proyectos.isEmpty && _equipos.isEmpty
            ? const EstadoCargando()
            : _mensajeError != null && _proyectos.isEmpty && _equipos.isEmpty
            ? EstadoError(mensaje: _mensajeError!, onReintentar: _cargar)
            : TabBarView(
                children: <Widget>[
                  ResumenOrganizacionTab(
                    organizacionId: org.id,
                    tareasApi: widget.tareasApi,
                    miembros: _miembros.length,
                    equipos: _equipos.length,
                    proyectos: _proyectos.length,
                    fijados: seleccionarProyectosFijados(_proyectos, _fijados),
                    onAbrirProyecto: _abrirProyecto,
                    onRefresh: _cargar,
                    cargarAlIniciar: widget.cargarAlIniciar,
                  ),
                  ListaProyectosOrganizacion(
                    proyectos: _proyectos,
                    fijados: _fijados,
                    onAlternarFijado: _alternarFijado,
                    onRefresh: _cargar,
                    onAbrirProyecto: _abrirProyecto,
                    onCrearProyecto: org.puede('proyectos:crear')
                        ? _crearProyecto
                        : null,
                  ),
                  TareasPage(
                    sesionStore: widget.sesionStore,
                    tareasApi: widget.tareasApi,
                    organizacionId: org.id,
                    tags: _tags,
                    responsables: responsablesOrg,
                    mostrarAppBar: false,
                    cargarAlIniciar: widget.cargarAlIniciar,
                  ),
                  ListaEquiposOrganizacion(
                    equipos: _equipos,
                    miembros: _miembros,
                    tags: _tags,
                    onRefresh: _cargar,
                    onAbrirEquipo: _abrirEquipo,
                    onCrearEquipo: org.puede('equipos:crear')
                        ? _crearEquipo
                        : null,
                  ),
                  VistaMetricas(
                    tareasApi: widget.tareasApi,
                    organizacionId: org.id,
                    proyectos: _proyectos,
                    equipos: _equipos,
                    miembros: _miembros,
                    cargarAlIniciar: widget.cargarAlIniciar,
                  ),
                  ListaMiembrosOrganizacion(
                    organizacion: org,
                    miembros: _miembros,
                    invitaciones: _invitaciones,
                    roles: _roles,
                    usuarioActualId: widget.sesionStore.usuario?.id,
                    organizacionesApi: widget.organizacionesApi,
                    onRefresh: _cargar,
                    onSalirOrganizacion: () {
                      if (mounted) context.pop(true);
                    },
                  ),
                  TagsPage(
                    sesionStore: widget.sesionStore,
                    tagsApi: widget.tagsApi,
                    organizacionId: org.id,
                    puedeGestionar: org.puede('tags:gestionar'),
                    mostrarAppBar: false,
                    onTagsCambiados: (nuevos) {
                      if (mounted) setState(() => _tags = nuevos);
                    },
                    cargarAlIniciar: widget.cargarAlIniciar,
                  ),
                  PlantillasPage(
                    sesionStore: widget.sesionStore,
                    plantillasApi: plantillasApi,
                    organizacionId: org.id,
                    puedeGestionar: org.puede('plantillas:gestionar'),
                    tags: _tags,
                    responsables: responsablesOrg,
                    mostrarAppBar: false,
                    cargarAlIniciar: widget.cargarAlIniciar,
                  ),
                  if (mostrarRoles)
                    ListaRolesOrganizacion(
                      organizacionId: org.id,
                      roles: _roles,
                      organizacionesApi: widget.organizacionesApi,
                      onRefresh: _cargar,
                      onCrearRol: _crearRol,
                      onEditarRol: _editarRol,
                    ),
                  if (mostrarAjustes)
                    AjustesOrganizacionTab(
                      organizacion: org,
                      onEditar: () => _editarOrganizacion(org),
                      onEliminar: () => _eliminarOrganizacion(org),
                    ),
                ],
              ),
      ),
    );
  }
}
