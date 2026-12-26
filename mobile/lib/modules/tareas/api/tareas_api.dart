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

part 'tareas_api_base.dart';
part 'tareas_api_crud.dart';
part 'tareas_api_informes.dart';
part 'tareas_api_listados.dart';
part 'tareas_api_lote.dart';

/// Cliente de API para `/api/tareas` y `/api/tareas/pendientes`.
/// Cuando [local] está presente, las tareas personales funcionan offline con caché
/// y cola de mutaciones.
class TareasApi extends _TareasApiBase
    with _ListadosTareas, _CrudTareas, _LoteTareas, _InformesTareas {
  const TareasApi({
    required super.apiClient,
    super.cola,
    super.local,
    super.conectividad,
    super.recordatorios,
  });
}
