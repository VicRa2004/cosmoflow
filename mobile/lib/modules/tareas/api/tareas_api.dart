import 'dart:async';

import '../../../core/api/api_client.dart';
import '../../../core/notificaciones/recordatorios_service.dart';
import '../../../core/offline/cola_sin_conexion.dart';
import '../models/actividad_tarea_model.dart';
import '../models/estadisticas_tareas_model.dart';
import '../models/tarea_model.dart';

/// Cliente de API para `/api/tareas` y `/api/tareas/pendientes`.
class TareasApi {
  const TareasApi({required this.apiClient, this.cola, this.recordatorios});

  final ApiClient apiClient;

  /// Con ella, crear sin red guarda la tarea para sincronizarla después.
  final ColaSinConexion? cola;

  /// Reprograma o cancela recordatorios locales al crear, editar o eliminar tareas.
  final RecordatoriosService? recordatorios;

  /// Obtiene las tareas pendientes ordenadas por vencimiento (`GET /api/tareas/pendientes`).
  /// Con `sinRevision = true`, excluye las «En revisión» (como la pestaña «Por hacer» web).
  Future<PaginaTareas> obtenerPendientes({
    int pagina = 1,
    int limite = 25,
    bool sinRevision = false,
  }) async {
    final query = <String, dynamic>{
      'pagina': pagina,
      'limite': limite,
      if (sinRevision) 'sinRevision': true,
    };
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/tareas/pendientes',
      queryParameters: query,
    );
    return PaginaTareas.fromJson(response.data ?? const <String, dynamic>{});
  }

  /// Obtiene las tareas «En revisión» que le toca aprobar o devolver al usuario.
  Future<PaginaTareas> obtenerPorRevisar({int pagina = 1, int limite = 20}) {
    return obtenerTodos(pagina: pagina, limite: limite, porRevisar: true);
  }

  /// Obtiene las tareas asignadas al usuario que ya envió a revisión.
  Future<PaginaTareas> obtenerEsperandoRevision({
    int pagina = 1,
    int limite = 20,
  }) {
    return obtenerTodos(
      pagina: pagina,
      limite: limite,
      asignadas: true,
      estado: EstadoTarea.enRevision,
    );
  }

  /// Obtiene el listado de tareas con filtros (`GET /api/tareas`).
  Future<PaginaTareas> obtenerTodos({
    int pagina = 1,
    int limite = 25,
    String? busqueda,
    EstadoTarea? estado,
    bool asignadas = false,
    bool porRevisar = false,
    bool? fijada,
    int? tagId,
    int? organizacionId,
    int? equipoId,
    int? proyectoId,
  }) async {
    final query = <String, dynamic>{'pagina': pagina, 'limite': limite};
    if (busqueda != null && busqueda.trim().isNotEmpty) {
      query['busqueda'] = busqueda.trim();
    }
    if (estado != null) {
      query['estado'] = estado.valorApi;
    }
    if (asignadas) {
      query['asignadas'] = true;
    }
    if (porRevisar) {
      query['porRevisar'] = true;
    }
    if (fijada == true) {
      query['fijada'] = 'true';
    }
    if (tagId != null) {
      query['tagId'] = tagId;
    }
    if (proyectoId != null) {
      query['proyectoId'] = proyectoId;
    } else if (equipoId != null) {
      query['equipoId'] = equipoId;
    } else if (organizacionId != null) {
      query['organizacionId'] = organizacionId;
    }

    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/tareas',
      queryParameters: query,
    );
    return PaginaTareas.fromJson(response.data ?? const <String, dynamic>{});
  }

  /// Crea una tarea nueva (`POST /api/tareas`).
  /// `null`: sin conexión, quedó en la cola y se enviará al recuperarla.
  Future<TareaDto?> crear({
    required String titulo,
    String contenido = '',
    EstadoTarea estado = EstadoTarea.pendiente,
    PrioridadTarea prioridad = PrioridadTarea.media,
    String? fechaInicio,
    String? fechaVencimiento,
    String? color,
    bool isFijada = false,
    int? dependeDeId,
    RecurrenciaTarea? recurrencia,
    List<int> tagIds = const <int>[],
    List<int> responsableIds = const <int>[],
    List<SubtareaDto> subtareas = const <SubtareaDto>[],
    int? organizacionId,
    int? equipoId,
    int? proyectoId,
  }) async {
    final datos = <String, dynamic>{
      'titulo': titulo.trim(),
      'contenido': contenido,
      'estado': estado.valorApi,
      'prioridad': prioridad.valorApi,
      'fechaInicio': (fechaInicio != null && fechaInicio.isNotEmpty)
          ? fechaInicio
          : null,
      'fechaVencimiento':
          (fechaVencimiento != null && fechaVencimiento.isNotEmpty)
          ? fechaVencimiento
          : null,
      'color': (color != null && color.isNotEmpty) ? color : null,
      'isFijada': isFijada,
      'dependeDeId': dependeDeId,
      'recurrencia': recurrencia?.valorApi,
      'tagIds': tagIds,
      'responsableIds': responsableIds,
      'subtareas': subtareas.map((s) => s.toJson()).toList(growable: false),
      if (proyectoId != null)
        'proyectoId': proyectoId
      else if (equipoId != null)
        'equipoId': equipoId
      else
        'organizacionId': ?organizacionId,
    };
    final respuesta = cola == null
        ? (await apiClient.dio.post<Map<String, dynamic>>(
            '/tareas',
            data: datos,
          )).data
        : await cola!.crearOEncolar('/tareas', datos);
    if (respuesta == null) return null;
    final tarea = TareaDto.fromJson(respuesta);
    if (recordatorios != null) {
      unawaited(recordatorios!.actualizarTarea(tarea));
    }
    return tarea;
  }

  /// Tareas con vencimiento (o inicio) entre dos días AAAA-MM-DD (`GET /api/tareas/calendario`).
  Future<List<TareaDto>> calendario(String desde, String hasta) async {
    final response = await apiClient.dio.get<List<dynamic>>(
      '/tareas/calendario',
      queryParameters: <String, dynamic>{'desde': desde, 'hasta': hasta},
    );
    return (response.data ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(TareaDto.fromJson)
        .toList(growable: false);
  }

  /// Una tarea por id (`GET /api/tareas/{id}`).
  Future<TareaDto> obtenerUno(int id) async {
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/tareas/$id',
    );
    return TareaDto.fromJson(response.data!);
  }

  /// Actualiza campos de una tarea existente (`PUT /api/tareas/{id}`).
  Future<TareaDto> actualizar(int id, Map<String, dynamic> datos) async {
    final response = await apiClient.dio.put<Map<String, dynamic>>(
      '/tareas/$id',
      data: datos,
    );
    final tarea = TareaDto.fromJson(response.data!);
    if (recordatorios != null) {
      unawaited(recordatorios!.actualizarTarea(tarea));
    }
    return tarea;
  }

  /// Alterna entre `completada` y `pendiente` (acción de `BotonCompletar`).
  Future<TareaDto> alternarCompletada(TareaDto tarea) {
    final nuevoEstado = tarea.estado == EstadoTarea.completada
        ? EstadoTarea.pendiente
        : EstadoTarea.completada;
    return actualizar(tarea.id, <String, dynamic>{
      'estado': nuevoEstado.valorApi,
    });
  }

  /// Cambia el estado de una tarea (por ejemplo al moverla en el tablero Kanban).
  Future<TareaDto> cambiarEstado(int id, EstadoTarea estado) {
    return actualizar(id, <String, dynamic>{'estado': estado.valorApi});
  }

  /// Alterna si la tarea está fijada arriba de los listados.
  Future<TareaDto> alternarFijada(TareaDto tarea) {
    return actualizar(tarea.id, <String, dynamic>{'isFijada': !tarea.isFijada});
  }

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

  /// Duplica una tarea (`POST /api/tareas/{id}/duplicar`).
  Future<TareaDto> duplicar(int id) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/tareas/$id/duplicar',
    );
    return TareaDto.fromJson(response.data!);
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

  /// Cambia el estado de varias tareas en lote (`POST /api/tareas/lote`).
  Future<int> aplicarLoteEstado(List<int> ids, EstadoTarea estado) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/tareas/lote',
      data: <String, dynamic>{
        'ids': ids,
        'accion': 'estado',
        'estado': estado.valorApi,
      },
    );
    return (response.data?['afectadas'] as num?)?.toInt() ?? ids.length;
  }

  /// Cambia la prioridad de varias tareas en lote (`POST /api/tareas/lote`).
  Future<int> aplicarLotePrioridad(
    List<int> ids,
    PrioridadTarea prioridad,
  ) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/tareas/lote',
      data: <String, dynamic>{
        'ids': ids,
        'accion': 'prioridad',
        'prioridad': prioridad.valorApi,
      },
    );
    return (response.data?['afectadas'] as num?)?.toInt() ?? ids.length;
  }

  /// Elimina varias tareas en lote (`POST /api/tareas/lote/eliminar`).
  Future<int> eliminarLote(List<int> ids) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/tareas/lote/eliminar',
      data: <String, dynamic>{'ids': ids},
    );
    for (final id in ids) {
      if (recordatorios != null) unawaited(recordatorios!.cancelarTarea(id));
    }
    return (response.data?['afectadas'] as num?)?.toInt() ?? ids.length;
  }

  /// Elimina una tarea (`DELETE /api/tareas/{id}`).
  Future<void> eliminar(int id) async {
    await apiClient.dio.delete<void>('/tareas/$id');
    if (recordatorios != null) {
      unawaited(recordatorios!.cancelarTarea(id));
    }
  }
}
