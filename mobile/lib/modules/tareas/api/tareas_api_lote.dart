part of 'tareas_api.dart';

/// Acciones sobre varias tareas a la vez.
mixin _LoteTareas on _TareasApiBase {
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
}
