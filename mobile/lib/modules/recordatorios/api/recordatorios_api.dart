import '../../../core/api/api_client.dart';
import '../models/recordatorio_model.dart';

/// Cliente de `/api/recordatorios` (recordatorios independientes de las tareas).
class RecordatoriosApi {
  const RecordatoriosApi({required this.apiClient});

  final ApiClient apiClient;

  /// [ambito]: `personal` u `organizacion`; `null` = todos.
  Future<PaginaRecordatorios> obtenerTodos({
    int pagina = 1,
    int limite = 50,
    String? ambito,
    EstadoRecordatorio? estado,
  }) async {
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/recordatorios',
      queryParameters: <String, dynamic>{
        'pagina': pagina,
        'limite': limite,
        'ambito': ?ambito,
        'estado': ?estado?.valorApi,
      },
    );
    return PaginaRecordatorios.fromJson(
      response.data ?? const <String, dynamic>{},
    );
  }

  Future<RecordatorioDto> obtenerUno(int id) =>
      _dto(apiClient.dio.get<Map<String, dynamic>>('/recordatorios/$id'));

  Future<RecordatorioDto> crear(Map<String, dynamic> datos) => _dto(
    apiClient.dio.post<Map<String, dynamic>>('/recordatorios', data: datos),
  );

  Future<RecordatorioDto> actualizar(int id, Map<String, dynamic> datos) =>
      _dto(
        apiClient.dio.put<Map<String, dynamic>>(
          '/recordatorios/$id',
          data: datos,
        ),
      );

  Future<RecordatorioDto> pausar(int id) => _dto(
    apiClient.dio.post<Map<String, dynamic>>('/recordatorios/$id/pausar'),
  );

  Future<RecordatorioDto> activar(int id) => _dto(
    apiClient.dio.post<Map<String, dynamic>>('/recordatorios/$id/activar'),
  );

  /// Lo manda a la papelera (30 días).
  Future<void> eliminar(int id) =>
      apiClient.dio.delete<void>('/recordatorios/$id');

  Future<RecordatorioDto> _dto(Future<dynamic> peticion) async {
    final response = await peticion;
    return RecordatorioDto.fromJson(
      (response.data as Map<String, dynamic>?) ?? const <String, dynamic>{},
    );
  }
}
