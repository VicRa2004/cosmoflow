part of 'tareas_api.dart';

/// Estadísticas, métricas e historial de actividad (siempre requieren red).
mixin _InformesTareas on _TareasApiBase {
  /// Recuento de tareas por destino (`GET /api/tareas/estadisticas`).
  Future<EstadisticasTareasDto> obtenerEstadisticas({
    int? organizacionId,
    int? equipoId,
    int? proyectoId,
  }) async {
    final query = <String, dynamic>{
      if (proyectoId != null)
        'proyectoId': proyectoId
      else if (equipoId != null)
        'equipoId': equipoId
      else
        'organizacionId': ?organizacionId,
    };
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/tareas/estadisticas',
      queryParameters: query,
    );
    return EstadisticasTareasDto.fromJson(
      response.data ?? const <String, dynamic>{},
    );
  }

  /// Métricas de una organización o, sin ella, las propias (`GET /api/tareas/metricas`).
  Future<MetricasTareasDto> obtenerMetricas({
    required RangoDias rango,
    int? organizacionId,
    int? proyectoId,
    int? equipoId,
    int? responsableId,
  }) async {
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/tareas/metricas',
      queryParameters: <String, dynamic>{
        'desde': rango.desde,
        'hasta': rango.hasta,
        'organizacionId': ?organizacionId,
        'proyectoId': ?proyectoId,
        'equipoId': ?equipoId,
        'responsableId': ?responsableId,
      },
    );
    return MetricasTareasDto.fromJson(
      response.data ?? const <String, dynamic>{},
    );
  }

  /// Historial de actividad de una tarea (`GET /api/tareas/{id}/actividad`).
  Future<PaginaActividadTarea> obtenerActividad(
    int id, {
    int? antesDe,
    int limite = 30,
  }) async {
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/tareas/$id/actividad',
      queryParameters: <String, dynamic>{'limite': limite, 'antesDe': ?antesDe},
    );
    return PaginaActividadTarea.fromJson(
      response.data ?? const <String, dynamic>{},
    );
  }

  /// Lo último en las tareas de una organización (`GET /api/tareas/actividad`).
  Future<PaginaActividadTarea> obtenerActividadOrganizacion(
    int organizacionId, {
    int limite = 12,
  }) async {
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/tareas/actividad',
      queryParameters: <String, dynamic>{
        'organizacionId': organizacionId,
        'limite': limite,
      },
    );
    return PaginaActividadTarea.fromJson(
      response.data ?? const <String, dynamic>{},
    );
  }
}
