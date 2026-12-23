import 'dart:async';

import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../../../core/notificaciones/recordatorios_service.dart';
import '../../../core/offline/cola_sin_conexion.dart';
import '../../../core/offline/conectividad_service.dart';
import '../../../core/offline/operacion_pendiente.dart';
import '../../../core/offline/tareas_local_store.dart';
import '../models/actividad_tarea_model.dart';
import '../../metricas/models/metricas_model.dart';
import '../models/estadisticas_tareas_model.dart';
import '../models/tarea_model.dart';

/// Cliente de API para `/api/tareas` y `/api/tareas/pendientes`.
/// Cuando [local] está presente, las tareas personales funcionan offline con caché
/// y cola de mutaciones.
class TareasApi {
  const TareasApi({
    required this.apiClient,
    this.cola,
    this.local,
    this.conectividad,
    this.recordatorios,
  });

  final ApiClient apiClient;
  final ColaSinConexion? cola;
  final TareasLocalStore? local;
  final ConectividadService? conectividad;
  final RecordatoriosService? recordatorios;

  int? get _uid => apiClient.sesionStore.usuario?.id;

  bool get _sinRed =>
      apiClient.sesionStore.sinConexion ||
      (conectividad != null && !conectividad!.tieneRed);

  static const PaginaTareas _paginaVacia = PaginaTareas(
    datos: <TareaDto>[],
    pagina: 1,
    totalPaginas: 1,
    totalElementos: 0,
  );

  /// Obtiene las tareas pendientes ordenadas por vencimiento (`GET /api/tareas/pendientes`).
  /// Con [todas], también las de sus organizaciones, equipos y proyectos (sin red,
  /// solo hay copia local de las personales).
  Future<PaginaTareas> obtenerPendientes({
    int pagina = 1,
    int limite = 25,
    bool sinRevision = false,
    bool todas = false,
    String? venceDesde,
    String? venceHasta,
    bool sinFecha = false,
    String? tipo,
    int? organizacionId,
    int? equipoId,
    int? proyectoId,
    PrioridadTarea? prioridad,
    EstadoTarea? estado,
    int? tagId,
  }) async {
    final uid = _uid;
    final usarLocal = local != null && uid != null;

    if (usarLocal && _sinRed) {
      return local!.listarPendientes(
        uid,
        pagina: pagina,
        limite: limite,
        sinRevision: sinRevision,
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
      );
    }

    final query = <String, dynamic>{
      'pagina': pagina,
      'limite': limite,
      if (sinRevision) 'sinRevision': true,
      if (todas) 'todas': true,
      if (sinFecha) 'sinFecha': true,
      if (!sinFecha && venceDesde != null) 'venceDesde': venceDesde,
      if (!sinFecha && venceHasta != null) 'venceHasta': venceHasta,
      'tipo': ?tipo,
      if (proyectoId != null)
        'proyectoId': proyectoId
      else if (equipoId != null)
        'equipoId': equipoId
      else
        'organizacionId': ?organizacionId,
      if (prioridad != null) 'prioridad': prioridad.valorApi,
      if (estado != null) 'estado': estado.valorApi,
      'tagId': ?tagId,
    };
    try {
      final response = await apiClient.dio.get<Map<String, dynamic>>(
        '/tareas/pendientes',
        queryParameters: query,
      );
      conectividad?.marcarConRed();
      return PaginaTareas.fromJson(response.data ?? const <String, dynamic>{});
    } on DioException catch (e) {
      if (usarLocal && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.listarPendientes(
          uid,
          pagina: pagina,
          limite: limite,
          sinRevision: sinRevision,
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
        );
      }
      rethrow;
    }
  }

  /// Obtiene las tareas «En revisión» que le toca aprobar o devolver al usuario.
  Future<PaginaTareas> obtenerPorRevisar({
    int pagina = 1,
    int limite = 20,
  }) async {
    if (local != null && _sinRed) return _paginaVacia;
    try {
      return await obtenerTodos(
        pagina: pagina,
        limite: limite,
        porRevisar: true,
      );
    } on DioException catch (e) {
      if (local != null && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return _paginaVacia;
      }
      rethrow;
    }
  }

  /// Obtiene las tareas asignadas al usuario que ya envió a revisión.
  Future<PaginaTareas> obtenerEsperandoRevision({
    int pagina = 1,
    int limite = 20,
  }) async {
    if (local != null && _sinRed) return _paginaVacia;
    try {
      return await obtenerTodos(
        pagina: pagina,
        limite: limite,
        asignadas: true,
        estado: EstadoTarea.enRevision,
      );
    } on DioException catch (e) {
      if (local != null && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return _paginaVacia;
      }
      rethrow;
    }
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
    OrdenTareas? orden,
  }) async {
    final uid = _uid;
    final esPersonal =
        organizacionId == null &&
        equipoId == null &&
        proyectoId == null &&
        !asignadas &&
        !porRevisar;
    final usarLocal = esPersonal && local != null && uid != null;

    if (usarLocal && _sinRed) {
      return local!.listarTareas(
        uid,
        pagina: pagina,
        limite: limite,
        busqueda: busqueda,
        estado: estado,
        fijada: fijada,
        tagId: tagId,
        orden: orden,
      );
    }

    final query = <String, dynamic>{'pagina': pagina, 'limite': limite};
    if (busqueda != null && busqueda.trim().isNotEmpty) {
      query['busqueda'] = busqueda.trim();
    }
    if (estado != null) query['estado'] = estado.valorApi;
    if (asignadas) query['asignadas'] = true;
    if (porRevisar) query['porRevisar'] = true;
    if (fijada == true) query['fijada'] = 'true';
    if (tagId != null) query['tagId'] = tagId;
    if (orden != null && orden != OrdenTareas.vencimiento) {
      query['orden'] = orden.valorApi;
    }
    if (proyectoId != null) {
      query['proyectoId'] = proyectoId;
    } else if (equipoId != null) {
      query['equipoId'] = equipoId;
    } else if (organizacionId != null) {
      query['organizacionId'] = organizacionId;
    }

    try {
      final response = await apiClient.dio.get<Map<String, dynamic>>(
        '/tareas',
        queryParameters: query,
      );
      conectividad?.marcarConRed();
      final paginaRes = PaginaTareas.fromJson(
        response.data ?? const <String, dynamic>{},
      );
      final sinFiltros =
          busqueda == null &&
          estado == null &&
          fijada != true &&
          tagId == null &&
          (orden == null || orden == OrdenTareas.vencimiento) &&
          pagina == 1 &&
          paginaRes.totalPaginas == 1;
      if (usarLocal && sinFiltros) {
        final protegidas =
            cola?.idsPendientes(uid, TipoEntidadOffline.tarea) ?? const <int>{};
        await local!.almacen.reemplazarTareasDesdeServidor(
          uid,
          paginaRes.datos,
          protegidas,
        );
      }
      return paginaRes;
    } on DioException catch (e) {
      if (usarLocal && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.listarTareas(
          uid,
          pagina: pagina,
          limite: limite,
          busqueda: busqueda,
          estado: estado,
          fijada: fijada,
          tagId: tagId,
          orden: orden,
        );
      }
      rethrow;
    }
  }

  /// Crea una tarea nueva (`POST /api/tareas`).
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
    OrdenTareas? orden,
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

    final uid = _uid;
    final esPersonal =
        organizacionId == null && equipoId == null && proyectoId == null;
    final usarLocal = esPersonal && local != null && uid != null;
    final clave = OperacionPendiente.nuevaClave();

    if (usarLocal && (_sinRed || (dependeDeId != null && dependeDeId < 0))) {
      return local!.crearTareaLocal(uid, datos, claveIdempotencia: clave);
    }

    if (!usarLocal && _sinRed && cola != null && uid != null) {
      await cola!.encolar(
        OperacionPendiente(
          usuarioId: uid,
          entidad: TipoEntidadOffline.tarea,
          tipo: TipoOperacionOffline.crear,
          entidadId: 0,
          datos: datos,
          creadaEn: DateTime.now(),
          clave: clave,
        ),
      );
      return null;
    }

    try {
      final response = await apiClient.dio.post<Map<String, dynamic>>(
        '/tareas',
        data: datos,
        options: Options(headers: <String, String>{'Idempotency-Key': clave}),
      );
      conectividad?.marcarConRed();
      final tarea = TareaDto.fromJson(response.data!);
      if (usarLocal) {
        await local!.almacen.guardarTarea(uid, tarea);
      }
      if (recordatorios != null) {
        unawaited(recordatorios!.actualizarTarea(tarea));
      }
      return tarea;
    } on DioException catch (e) {
      if (ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        if (usarLocal) {
          return local!.crearTareaLocal(uid, datos, claveIdempotencia: clave);
        }
        if (cola != null && uid != null) {
          await cola!.encolar(
            OperacionPendiente(
              usuarioId: uid,
              entidad: TipoEntidadOffline.tarea,
              tipo: TipoOperacionOffline.crear,
              entidadId: 0,
              datos: datos,
              creadaEn: DateTime.now(),
              clave: clave,
            ),
          );
          return null;
        }
      }
      rethrow;
    }
  }

  /// Tareas con vencimiento (o inicio) entre dos días AAAA-MM-DD (`GET /api/tareas/calendario`).
  Future<List<TareaDto>> calendario(String desde, String hasta) async {
    final uid = _uid;
    final usarLocal = local != null && uid != null;

    if (usarLocal && _sinRed) {
      return local!.listarCalendario(uid, desde, hasta);
    }

    try {
      final response = await apiClient.dio.get<List<dynamic>>(
        '/tareas/calendario',
        queryParameters: <String, dynamic>{'desde': desde, 'hasta': hasta},
      );
      conectividad?.marcarConRed();
      return (response.data ?? const <dynamic>[])
          .whereType<Map<String, dynamic>>()
          .map(TareaDto.fromJson)
          .toList(growable: false);
    } on DioException catch (e) {
      if (usarLocal && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.listarCalendario(uid, desde, hasta);
      }
      rethrow;
    }
  }

  /// Una tarea por id (`GET /api/tareas/{id}`).
  Future<TareaDto> obtenerUno(int id) async {
    final uid = _uid;
    if (local != null && uid != null && (id < 0 || _sinRed)) {
      final cacheada = await local!.obtenerTarea(uid, id);
      if (cacheada != null) return cacheada;
    }

    try {
      final response = await apiClient.dio.get<Map<String, dynamic>>(
        '/tareas/$id',
      );
      conectividad?.marcarConRed();
      final dto = TareaDto.fromJson(response.data!);
      if (local != null &&
          uid != null &&
          !dto.isCompartida &&
          !(cola?.esPendiente(uid, TipoEntidadOffline.tarea, dto.id) ??
              false)) {
        await local!.almacen.guardarTarea(uid, dto);
      }
      return dto;
    } on DioException catch (e) {
      if (local != null && uid != null && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        final cacheada = await local!.obtenerTarea(uid, id);
        if (cacheada != null) return cacheada;
      }
      rethrow;
    }
  }

  /// Actualiza campos de una tarea existente (`PUT /api/tareas/{id}`).
  Future<TareaDto> actualizar(int id, Map<String, dynamic> datos) async {
    final uid = _uid;
    final enLocal = (local != null && uid != null)
        ? await local!.obtenerTarea(uid, id)
        : null;
    final esPersonal = id < 0 || (enLocal != null && !enLocal.isCompartida);

    if (local != null && uid != null && (id < 0 || (_sinRed && esPersonal))) {
      return local!.actualizarTareaLocal(uid, id, datos);
    }

    try {
      final response = await apiClient.dio.put<Map<String, dynamic>>(
        '/tareas/$id',
        data: datos,
      );
      conectividad?.marcarConRed();
      final tarea = TareaDto.fromJson(response.data!);
      if (local != null && uid != null && !tarea.isCompartida) {
        await local!.almacen.guardarTarea(uid, tarea);
      }
      if (recordatorios != null) {
        unawaited(recordatorios!.actualizarTarea(tarea));
      }
      return tarea;
    } on DioException catch (e) {
      if (local != null &&
          uid != null &&
          esPersonal &&
          ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.actualizarTareaLocal(uid, id, datos);
      }
      rethrow;
    }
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
  Future<TareaDto> cambiarEstado(int id, EstadoTarea estado) =>
      actualizar(id, <String, dynamic>{'estado': estado.valorApi});

  /// Alterna si la tarea está fijada arriba de los listados.
  Future<TareaDto> alternarFijada(TareaDto tarea) =>
      actualizar(tarea.id, <String, dynamic>{'isFijada': !tarea.isFijada});

  /// Recuento de tareas por destino (`GET /api/tareas/estadisticas`).
  Future<EstadisticasTareasDto> obtenerEstadisticas({
    int? organizacionId,
    int? equipoId,
    int? proyectoId,
    OrdenTareas? orden,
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

  /// Duplica una tarea (`POST /api/tareas/{id}/duplicar`).
  Future<TareaDto> duplicar(int id) async {
    final uid = _uid;
    final enLocal = (local != null && uid != null)
        ? await local!.obtenerTarea(uid, id)
        : null;
    final esPersonal = id < 0 || (enLocal != null && !enLocal.isCompartida);

    if (local != null && uid != null && (id < 0 || (_sinRed && esPersonal))) {
      return local!.duplicarTareaLocal(uid, id);
    }

    try {
      final response = await apiClient.dio.post<Map<String, dynamic>>(
        '/tareas/$id/duplicar',
      );
      conectividad?.marcarConRed();
      final dto = TareaDto.fromJson(response.data!);
      if (local != null && uid != null && !dto.isCompartida) {
        await local!.almacen.guardarTarea(uid, dto);
      }
      return dto;
    } on DioException catch (e) {
      if (local != null &&
          uid != null &&
          esPersonal &&
          ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.duplicarTareaLocal(uid, id);
      }
      rethrow;
    }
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

  Future<bool> _todasPersonalesEnLocal(int uid, List<int> ids) async {
    if (local == null || ids.isEmpty) return false;
    for (final id in ids) {
      if (id < 0) continue;
      final t = await local!.obtenerTarea(uid, id);
      if (t == null || t.isCompartida) return false;
    }
    return true;
  }

  /// Cambia el estado de varias tareas en lote (`POST /api/tareas/lote`).
  Future<int> aplicarLoteEstado(List<int> ids, EstadoTarea estado) async {
    final uid = _uid;
    final todasLocales = uid != null && await _todasPersonalesEnLocal(uid, ids);
    final tieneIdsNegativos = ids.any((id) => id < 0);

    if (todasLocales && (tieneIdsNegativos || _sinRed)) {
      for (final id in ids) {
        await local!.actualizarTareaLocal(uid, id, <String, dynamic>{
          'estado': estado.valorApi,
        });
      }
      return ids.length;
    }

    try {
      final response = await apiClient.dio.post<Map<String, dynamic>>(
        '/tareas/lote',
        data: <String, dynamic>{
          'ids': ids,
          'accion': 'estado',
          'estado': estado.valorApi,
        },
      );
      conectividad?.marcarConRed();
      return (response.data?['afectadas'] as num?)?.toInt() ?? ids.length;
    } on DioException catch (e) {
      if (todasLocales && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        for (final id in ids) {
          await local!.actualizarTareaLocal(uid, id, <String, dynamic>{
            'estado': estado.valorApi,
          });
        }
        return ids.length;
      }
      rethrow;
    }
  }

  /// Cambia la prioridad de varias tareas en lote (`POST /api/tareas/lote`).
  Future<int> aplicarLotePrioridad(
    List<int> ids,
    PrioridadTarea prioridad,
  ) async {
    final uid = _uid;
    final todasLocales = uid != null && await _todasPersonalesEnLocal(uid, ids);
    final tieneIdsNegativos = ids.any((id) => id < 0);

    if (todasLocales && (tieneIdsNegativos || _sinRed)) {
      for (final id in ids) {
        await local!.actualizarTareaLocal(uid, id, <String, dynamic>{
          'prioridad': prioridad.valorApi,
        });
      }
      return ids.length;
    }

    try {
      final response = await apiClient.dio.post<Map<String, dynamic>>(
        '/tareas/lote',
        data: <String, dynamic>{
          'ids': ids,
          'accion': 'prioridad',
          'prioridad': prioridad.valorApi,
        },
      );
      conectividad?.marcarConRed();
      return (response.data?['afectadas'] as num?)?.toInt() ?? ids.length;
    } on DioException catch (e) {
      if (todasLocales && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        for (final id in ids) {
          await local!.actualizarTareaLocal(uid, id, <String, dynamic>{
            'prioridad': prioridad.valorApi,
          });
        }
        return ids.length;
      }
      rethrow;
    }
  }

  /// Elimina varias tareas en lote (`POST /api/tareas/lote/eliminar`).
  Future<int> eliminarLote(List<int> ids) async {
    final uid = _uid;
    final todasLocales = uid != null && await _todasPersonalesEnLocal(uid, ids);
    final tieneIdsNegativos = ids.any((id) => id < 0);

    if (todasLocales && (tieneIdsNegativos || _sinRed)) {
      for (final id in ids) {
        await local!.eliminarTareaLocal(uid, id);
      }
      return ids.length;
    }

    try {
      final response = await apiClient.dio.post<Map<String, dynamic>>(
        '/tareas/lote/eliminar',
        data: <String, dynamic>{'ids': ids},
      );
      conectividad?.marcarConRed();
      for (final id in ids) {
        if (local != null && uid != null) {
          await local!.almacen.eliminarTarea(uid, id);
        }
        if (recordatorios != null) unawaited(recordatorios!.cancelarTarea(id));
      }
      return (response.data?['afectadas'] as num?)?.toInt() ?? ids.length;
    } on DioException catch (e) {
      if (todasLocales && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        for (final id in ids) {
          await local!.eliminarTareaLocal(uid, id);
        }
        return ids.length;
      }
      rethrow;
    }
  }

  /// Elimina una tarea (`DELETE /api/tareas/{id}`).
  Future<void> eliminar(int id) async {
    final uid = _uid;
    final enLocal = (local != null && uid != null)
        ? await local!.obtenerTarea(uid, id)
        : null;
    final esPersonal = id < 0 || (enLocal != null && !enLocal.isCompartida);

    if (local != null && uid != null && (id < 0 || (_sinRed && esPersonal))) {
      await local!.eliminarTareaLocal(uid, id);
      return;
    }

    try {
      await apiClient.dio.delete<void>('/tareas/$id');
      conectividad?.marcarConRed();
      if (local != null && uid != null && esPersonal) {
        await local!.almacen.eliminarTarea(uid, id);
      }
      if (recordatorios != null) {
        unawaited(recordatorios!.cancelarTarea(id));
      }
    } on DioException catch (e) {
      if (local != null &&
          uid != null &&
          esPersonal &&
          ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        await local!.eliminarTareaLocal(uid, id);
        return;
      }
      rethrow;
    }
  }
}
