import '../../../core/api/api_client.dart';
import '../models/organizacion_models.dart';

/// Cliente de API para `/api/organizaciones`, equipos y proyectos.
class OrganizacionesApi {
  const OrganizacionesApi({required this.apiClient});

  final ApiClient apiClient;

  /// Organizaciones a las que pertenece el usuario (`GET /api/organizaciones`).
  Future<PaginaOrganizaciones> obtenerTodas({
    int pagina = 1,
    int limite = 50,
    String? nombre,
    String orden = 'recientes',
  }) async {
    final query = <String, dynamic>{
      'pagina': pagina,
      'limite': limite,
      'orden': orden,
    };
    if (nombre != null && nombre.trim().isNotEmpty) {
      query['nombre'] = nombre.trim();
    }
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/organizaciones',
      queryParameters: query,
    );
    return PaginaOrganizaciones.fromJson(
      response.data ?? const <String, dynamic>{},
    );
  }

  /// Detalle de una organización (`GET /api/organizaciones/{id}`).
  Future<OrganizacionDto> obtenerUna(int id) async {
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/organizaciones/$id',
    );
    return OrganizacionDto.fromJson(response.data!);
  }

  /// Crea una organización (`POST /api/organizaciones`).
  Future<OrganizacionDto> crear({
    required String nombre,
    String descripcion = '',
    required String color,
  }) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/organizaciones',
      data: <String, dynamic>{
        'nombre': nombre.trim(),
        'descripcion': descripcion.trim(),
        'color': color,
      },
    );
    return OrganizacionDto.fromJson(response.data!);
  }

  /// Actualiza una organización (`PUT /api/organizaciones/{id}`).
  Future<OrganizacionDto> actualizar(
    int id, {
    required String nombre,
    String descripcion = '',
    required String color,
  }) async {
    final response = await apiClient.dio.put<Map<String, dynamic>>(
      '/organizaciones/$id',
      data: <String, dynamic>{
        'nombre': nombre.trim(),
        'descripcion': descripcion.trim(),
        'color': color,
      },
    );
    return OrganizacionDto.fromJson(response.data!);
  }

  /// Elimina una organización (`DELETE /api/organizaciones/{id}`).
  Future<void> eliminar(int id) async {
    await apiClient.dio.delete<void>('/organizaciones/$id');
  }

  /// Miembros de una organización (`GET /api/organizaciones/{id}/miembros`).
  Future<List<MiembroDto>> obtenerMiembros(int organizacionId) async {
    final response = await apiClient.dio.get<List<dynamic>>(
      '/organizaciones/$organizacionId/miembros',
    );
    return (response.data ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(MiembroDto.fromJson)
        .toList(growable: false);
  }

  /// Quita a un miembro (con el propio id, sale; con otro, lo expulsa).
  Future<void> quitarMiembro(int organizacionId, int usuarioId) async {
    await apiClient.dio.delete<void>(
      '/organizaciones/$organizacionId/miembros/$usuarioId',
    );
  }

  /// Delega la administración de la organización en otro miembro.
  Future<void> delegarAdmin(int organizacionId, int usuarioId) async {
    await apiClient.dio.post<void>(
      '/organizaciones/$organizacionId/delegar',
      data: <String, dynamic>{'usuarioId': usuarioId},
    );
  }

  /// Invitaciones pendientes (`GET /api/organizaciones/{id}/invitaciones`).
  Future<List<InvitacionDto>> obtenerInvitaciones(int organizacionId) async {
    final response = await apiClient.dio.get<List<dynamic>>(
      '/organizaciones/$organizacionId/invitaciones',
    );
    return (response.data ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(InvitacionDto.fromJson)
        .toList(growable: false);
  }

  /// Envía una invitación por email (`POST /api/organizaciones/{id}/invitaciones`).
  Future<InvitacionDto> invitar(int organizacionId, String email) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/organizaciones/$organizacionId/invitaciones',
      data: <String, dynamic>{'email': email.trim()},
    );
    return InvitacionDto.fromJson(response.data!);
  }

  /// Reenvía una invitación (`POST /api/organizaciones/{id}/invitaciones/{invId}/reenviar`).
  Future<InvitacionDto> reenviarInvitacion(
    int organizacionId,
    int invitacionId,
  ) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/organizaciones/$organizacionId/invitaciones/$invitacionId/reenviar',
    );
    return InvitacionDto.fromJson(response.data!);
  }

  /// Cancela una invitación (`DELETE /api/organizaciones/{id}/invitaciones/{invId}`).
  Future<void> cancelarInvitacion(int organizacionId, int invitacionId) async {
    await apiClient.dio.delete<void>(
      '/organizaciones/$organizacionId/invitaciones/$invitacionId',
    );
  }

  /// Catálogo de permisos y plantillas (`GET /api/organizaciones/{id}/roles/catalogo`).
  Future<CatalogoPermisosOrganizacionDto> obtenerCatalogoPermisos(
    int organizacionId,
  ) async {
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/organizaciones/$organizacionId/roles/catalogo',
    );
    return CatalogoPermisosOrganizacionDto.fromJson(
      response.data ?? const <String, dynamic>{},
    );
  }

  /// Roles de una organización (`GET /api/organizaciones/{id}/roles`).
  Future<List<RolOrganizacionDto>> obtenerRoles(int organizacionId) async {
    final response = await apiClient.dio.get<List<dynamic>>(
      '/organizaciones/$organizacionId/roles',
    );
    return (response.data ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(RolOrganizacionDto.fromJson)
        .toList(growable: false);
  }

  /// Crea un rol (`POST /api/organizaciones/{id}/roles`).
  Future<RolOrganizacionDto> crearRol(
    int organizacionId, {
    required String nombre,
    required List<String> permisos,
  }) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/organizaciones/$organizacionId/roles',
      data: <String, dynamic>{'nombre': nombre.trim(), 'permisos': permisos},
    );
    return RolOrganizacionDto.fromJson(response.data!);
  }

  /// Actualiza un rol (`PUT /api/organizaciones/{id}/roles/{rolId}`).
  Future<RolOrganizacionDto> actualizarRol(
    int organizacionId,
    int rolId, {
    required String nombre,
    required List<String> permisos,
  }) async {
    final response = await apiClient.dio.put<Map<String, dynamic>>(
      '/organizaciones/$organizacionId/roles/$rolId',
      data: <String, dynamic>{'nombre': nombre.trim(), 'permisos': permisos},
    );
    return RolOrganizacionDto.fromJson(response.data!);
  }

  /// Elimina un rol (`DELETE /api/organizaciones/{id}/roles/{rolId}`).
  Future<void> eliminarRol(int organizacionId, int rolId) async {
    await apiClient.dio.delete<void>(
      '/organizaciones/$organizacionId/roles/$rolId',
    );
  }

  /// Asigna los roles de un miembro (`PUT /api/organizaciones/{id}/miembros/{usuarioId}/roles`).
  Future<void> asignarRoles(
    int organizacionId,
    int usuarioId,
    List<int> rolIds,
  ) async {
    await apiClient.dio.put<void>(
      '/organizaciones/$organizacionId/miembros/$usuarioId/roles',
      data: <String, dynamic>{'rolIds': rolIds},
    );
  }

  /// Equipos de una organización (`GET /api/organizaciones/{id}/equipos`).
  Future<List<EquipoDto>> obtenerEquipos(
    int organizacionId, {
    int? tagId,
  }) async {
    final response = await apiClient.dio.get<List<dynamic>>(
      '/organizaciones/$organizacionId/equipos',
      queryParameters: tagId != null ? <String, dynamic>{'tagId': tagId} : null,
    );
    return (response.data ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(EquipoDto.fromJson)
        .toList(growable: false);
  }

  /// Crea un equipo (`POST /api/organizaciones/{id}/equipos`).
  Future<EquipoDto> crearEquipo(
    int organizacionId, {
    required String nombre,
    String descripcion = '',
    required String color,
    required List<int> miembroIds,
    int? liderId,
    List<int> tagIds = const <int>[],
  }) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/organizaciones/$organizacionId/equipos',
      data: <String, dynamic>{
        'nombre': nombre.trim(),
        'descripcion': descripcion.trim(),
        'color': color,
        'miembroIds': miembroIds,
        'liderId': liderId,
        'tagIds': tagIds,
      },
    );
    return EquipoDto.fromJson(response.data!);
  }

  /// Actualiza un equipo (`PUT /api/organizaciones/{id}/equipos/{equipoId}`).
  Future<EquipoDto> actualizarEquipo(
    int organizacionId,
    int equipoId, {
    required String nombre,
    String descripcion = '',
    required String color,
    required List<int> miembroIds,
    int? liderId,
    List<int> tagIds = const <int>[],
  }) async {
    final response = await apiClient.dio.put<Map<String, dynamic>>(
      '/organizaciones/$organizacionId/equipos/$equipoId',
      data: <String, dynamic>{
        'nombre': nombre.trim(),
        'descripcion': descripcion.trim(),
        'color': color,
        'miembroIds': miembroIds,
        'liderId': liderId,
        'tagIds': tagIds,
      },
    );
    return EquipoDto.fromJson(response.data!);
  }

  /// Actualiza los delegados de un equipo (`PUT /api/organizaciones/{id}/equipos/{equipoId}/delegados`).
  Future<EquipoDto> actualizarDelegados(
    int organizacionId,
    int equipoId,
    List<int> usuarioIds,
  ) async {
    final response = await apiClient.dio.put<Map<String, dynamic>>(
      '/organizaciones/$organizacionId/equipos/$equipoId/delegados',
      data: <String, dynamic>{'usuarioIds': usuarioIds},
    );
    return EquipoDto.fromJson(response.data!);
  }

  /// Elimina un equipo (`DELETE /api/organizaciones/{id}/equipos/{equipoId}`).
  Future<void> eliminarEquipo(int organizacionId, int equipoId) async {
    await apiClient.dio.delete<void>(
      '/organizaciones/$organizacionId/equipos/$equipoId',
    );
  }

  /// Proyectos de una organización (`GET /api/organizaciones/{id}/proyectos`).
  Future<List<ProyectoDto>> obtenerProyectos(
    int organizacionId, {
    EstadoProyecto? estado,
  }) async {
    final response = await apiClient.dio.get<List<dynamic>>(
      '/organizaciones/$organizacionId/proyectos',
      queryParameters: estado != null
          ? <String, dynamic>{'estado': estado.valorApi}
          : null,
    );
    return (response.data ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(ProyectoDto.fromJson)
        .toList(growable: false);
  }

  /// Crea un proyecto (`POST /api/organizaciones/{id}/proyectos`).
  Future<ProyectoDto> crearProyecto(
    int organizacionId, {
    required String nombre,
    String descripcion = '',
    required EstadoProyecto estado,
    String? color,
    String? fechaInicio,
    String? fechaFin,
    List<int> equipoIds = const <int>[],
    List<int> integranteIds = const <int>[],
  }) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/organizaciones/$organizacionId/proyectos',
      data: <String, dynamic>{
        'nombre': nombre.trim(),
        'descripcion': descripcion.trim(),
        'estado': estado.valorApi,
        'color': color,
        'fechaInicio': fechaInicio,
        'fechaFin': fechaFin,
        'equipoIds': equipoIds,
        'integranteIds': integranteIds,
      },
    );
    return ProyectoDto.fromJson(response.data!);
  }

  /// Actualiza un proyecto (`PUT /api/organizaciones/{id}/proyectos/{proyectoId}`).
  Future<ProyectoDto> actualizarProyecto(
    int organizacionId,
    int proyectoId, {
    required String nombre,
    String descripcion = '',
    required EstadoProyecto estado,
    String? color,
    String? fechaInicio,
    String? fechaFin,
    List<int> equipoIds = const <int>[],
    List<int> integranteIds = const <int>[],
  }) async {
    final response = await apiClient.dio.put<Map<String, dynamic>>(
      '/organizaciones/$organizacionId/proyectos/$proyectoId',
      data: <String, dynamic>{
        'nombre': nombre.trim(),
        'descripcion': descripcion.trim(),
        'estado': estado.valorApi,
        'color': color,
        'fechaInicio': fechaInicio,
        'fechaFin': fechaFin,
        'equipoIds': equipoIds,
        'integranteIds': integranteIds,
      },
    );
    return ProyectoDto.fromJson(response.data!);
  }

  /// Elimina un proyecto (`DELETE /api/organizaciones/{id}/proyectos/{proyectoId}`).
  Future<void> eliminarProyecto(int organizacionId, int proyectoId) async {
    await apiClient.dio.delete<void>(
      '/organizaciones/$organizacionId/proyectos/$proyectoId',
    );
  }

  /// Proyectos fijados por organización, en su orden (`GET /api/preferencias`).
  Future<ProyectosFijados> obtenerProyectosFijados() async {
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/preferencias',
    );
    return leerProyectosFijados(response.data);
  }

  /// Fija o desfija un proyecto (`PUT /api/preferencias`). Parte de lo guardado en
  /// el servidor para no pisar lo que se haya fijado en otro dispositivo.
  Future<ProyectosFijados> alternarProyectoFijado(
    int organizacionId,
    int proyectoId,
  ) async {
    final todos = await obtenerProyectosFijados();
    final fijados = todos[organizacionId] ?? const <int>[];
    final siguientes = <int, List<int>>{
      ...todos,
      organizacionId: fijados.contains(proyectoId)
          ? fijados.where((id) => id != proyectoId).toList(growable: false)
          : <int>[...fijados, proyectoId],
    };
    final response = await apiClient.dio.put<Map<String, dynamic>>(
      '/preferencias',
      data: <String, dynamic>{
        'proyectosFijados': <String, List<int>>{
          for (final e in siguientes.entries) '${e.key}': e.value,
        },
      },
    );
    return leerProyectosFijados(response.data);
  }
}

/// Organización → ids de sus proyectos fijados (preferencia de la cuenta).
typedef ProyectosFijados = Map<int, List<int>>;

/// Igual que `MAX_PROYECTOS_FIJADOS` del backend.
const int maxProyectosFijados = 5;

ProyectosFijados leerProyectosFijados(Map<String, dynamic>? preferencias) {
  final json = preferencias?['proyectosFijados'];
  return <int, List<int>>{
    if (json is Map)
      for (final e in json.entries)
        if (int.tryParse('${e.key}') case final int id when e.value is List)
          id: (e.value as List<dynamic>)
              .whereType<num>()
              .map((n) => n.toInt())
              .toList(growable: false),
  };
}

/// Los [proyectos] fijados que siguen existiendo, en el orden en que se fijaron.
List<ProyectoDto> seleccionarProyectosFijados(
  List<ProyectoDto> proyectos,
  List<int> fijados,
) {
  final porId = <int, ProyectoDto>{for (final p in proyectos) p.id: p};
  return fijados
      .map((id) => porId[id])
      .whereType<ProyectoDto>()
      .toList(growable: false);
}
