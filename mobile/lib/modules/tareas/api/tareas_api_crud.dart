part of 'tareas_api.dart';

/// Operaciones sobre una sola tarea: crear, leer, actualizar, duplicar y eliminar.
mixin _CrudTareas on _TareasApiBase {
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
