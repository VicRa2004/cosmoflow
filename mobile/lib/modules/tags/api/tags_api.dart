import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../../../core/offline/almacen_local.dart';
import '../../../core/offline/cola_sin_conexion.dart';
import '../../../core/offline/conectividad_service.dart';
import '../models/tag_model.dart';

/// Cliente de API para `/api/tags` y `/api/organizaciones/{id}/tags`.
/// Cuando [almacen] está presente, las etiquetas personales se cachean para
/// poder consultarlas y asignarlas sin conexión.
class TagsApi {
  const TagsApi({required this.apiClient, this.almacen, this.conectividad});

  final ApiClient apiClient;
  final AlmacenLocal? almacen;
  final ConectividadService? conectividad;

  int? get _uid => apiClient.sesionStore.usuario?.id;

  bool get _sinRed =>
      apiClient.sesionStore.sinConexion ||
      (conectividad != null && !conectividad!.tieneRed);

  String _rutaBase(int? organizacionId) =>
      organizacionId != null ? '/organizaciones/$organizacionId/tags' : '/tags';

  Future<PaginaTags> _leerLocal(int uid, String? nombre) async {
    final todos = await almacen!.leerTags(uid);
    final q = nombre?.trim().toLowerCase() ?? '';
    final filtrados = q.isEmpty
        ? todos
        : todos
              .where((t) => t.nombre.toLowerCase().contains(q))
              .toList(growable: false);
    return PaginaTags(
      datos: filtrados,
      pagina: 1,
      totalPaginas: 1,
      totalElementos: filtrados.length,
    );
  }

  /// Obtiene las etiquetas personales o de una organización.
  Future<PaginaTags> obtenerTodos({
    int pagina = 1,
    int limite = 50,
    String? nombre,
    int? organizacionId,
  }) async {
    final uid = _uid;
    final usarLocal = organizacionId == null && almacen != null && uid != null;

    if (usarLocal && _sinRed) {
      return _leerLocal(uid, nombre);
    }

    final query = <String, dynamic>{'pagina': pagina, 'limite': limite};
    if (nombre != null && nombre.trim().isNotEmpty) {
      query['nombre'] = nombre.trim();
    }

    try {
      final response = await apiClient.dio.get<Map<String, dynamic>>(
        _rutaBase(organizacionId),
        queryParameters: query,
      );
      conectividad?.marcarConRed();
      final res = PaginaTags.fromJson(
        response.data ?? const <String, dynamic>{},
      );
      if (usarLocal &&
          (nombre == null || nombre.trim().isEmpty) &&
          pagina == 1 &&
          res.totalPaginas == 1) {
        await almacen!.reemplazarTags(uid, res.datos);
      }
      return res;
    } on DioException catch (e) {
      if (usarLocal && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return _leerLocal(uid, nombre);
      }
      rethrow;
    }
  }

  /// Crea una nueva etiqueta (`POST /api/tags` o `/api/organizaciones/{id}/tags`).
  Future<TagDto> crear({
    required String nombre,
    String? color,
    int? organizacionId,
  }) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      _rutaBase(organizacionId),
      data: <String, dynamic>{
        'nombre': nombre.trim(),
        'color': (color != null && color.isNotEmpty) ? color : null,
      },
    );
    return TagDto.fromJson(response.data!);
  }

  /// Actualiza una etiqueta existente (`PUT .../tags/{id}`).
  Future<TagDto> actualizar(
    int id, {
    required String nombre,
    String? color,
    int? organizacionId,
  }) async {
    final response = await apiClient.dio.put<Map<String, dynamic>>(
      '${_rutaBase(organizacionId)}/$id',
      data: <String, dynamic>{
        'nombre': nombre.trim(),
        'color': (color != null && color.isNotEmpty) ? color : null,
      },
    );
    return TagDto.fromJson(response.data!);
  }

  /// Elimina una etiqueta (`DELETE .../tags/{id}`).
  Future<void> eliminar(int id, {int? organizacionId}) async {
    await apiClient.dio.delete<void>('${_rutaBase(organizacionId)}/$id');
  }
}
