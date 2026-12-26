part of 'tareas_api.dart';

/// Listados paginados y calendario, con respaldo en la copia local sin red.
mixin _ListadosTareas on _TareasApiBase {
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
}
