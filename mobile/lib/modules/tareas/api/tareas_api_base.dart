part of 'tareas_api.dart';

/// Dependencias y estado de conexión que comparten los grupos de operaciones.
abstract class _TareasApiBase {
  const _TareasApiBase({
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
}
