import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../../modules/auth/api/auth_api.dart';
import '../../modules/notas/models/carpeta_model.dart';
import '../../modules/notas/models/nota_model.dart';
import '../../modules/tags/models/tag_model.dart';
import '../../modules/tareas/models/tarea_model.dart';
import '../api/api_client.dart';
import '../notificaciones/recordatorios_service.dart';
import 'almacen_local.dart';
import 'cola_sin_conexion.dart';
import 'conectividad_service.dart';
import 'operacion_pendiente.dart';

/// Orquesta la sincronización completa Push (cola local) -> Pull (snapshot
/// personal paginado) -> Recordatorios locales.
class SincronizadorOffline extends ChangeNotifier {
  SincronizadorOffline({
    required this.apiClient,
    required this.authApi,
    required this.almacen,
    required this.cola,
    required this.conectividad,
    this.recordatorios,
  });

  final ApiClient apiClient;
  final AuthApi authApi;
  final AlmacenLocal almacen;
  final ColaSinConexion cola;
  final ConectividadService conectividad;
  final RecordatoriosService? recordatorios;

  bool _enCurso = false;
  DateTime? _ultimaSincronizacion;

  bool get sincronizando => _enCurso;
  DateTime? get ultimaSincronizacion => _ultimaSincronizacion;

  /// Ejecuta Push y Pull de datos personales. Garantiza ejecución serializada
  /// para respetar la rotación de refresh token.
  Future<int> sincronizar({
    bool forzarPull = false,
    bool forzarRecordatorios = false,
  }) async {
    final sesion = apiClient.sesionStore;
    if (!sesion.isAutenticado || _enCurso) return 0;
    if (!conectividad.tieneRed && !forzarPull) return 0;

    _enCurso = true;
    notifyListeners();

    var enviadas = 0;
    try {
      if (sesion.sinConexion || sesion.accessToken == null) {
        final restaurada = await authApi.restaurarSesion();
        if (!restaurada) return 0;
      }

      conectividad.marcarConRed();
      final uid = sesion.usuario?.id;
      if (uid == null) return 0;

      enviadas = await cola.sincronizar();

      final debeHacerPull =
          forzarPull || enviadas > 0 || _ultimaSincronizacion == null;
      if (debeHacerPull && conectividad.tieneRed) {
        await _pullPersonal(uid);
        _ultimaSincronizacion = DateTime.now();
      }

      if (forzarRecordatorios || enviadas > 0) {
        await recordatorios?.sincronizar(
          forzar: forzarRecordatorios || enviadas > 0,
        );
      }
    } on DioException catch (e) {
      if (ColaSinConexion.esErrorDeRed(e)) {
        conectividad.marcarSinRed();
      } else {
        debugPrint('Error HTTP en sincronización offline: ${e.message}');
      }
    } catch (e) {
      debugPrint('Error inesperado en sincronización offline: $e');
    } finally {
      _enCurso = false;
      notifyListeners();
    }
    return enviadas;
  }

  Future<void> _pullPersonal(int uid) async {
    final notas = await _descargarNotasPersonales();
    await almacen.reemplazarNotasDesdeServidor(
      uid,
      notas,
      cola.idsPendientes(uid, TipoEntidadOffline.nota),
    );

    final carpetas = await _descargarCarpetasPersonales();
    await almacen.reemplazarCarpetasDesdeServidor(
      uid,
      carpetas,
      cola.idsPendientes(uid, TipoEntidadOffline.carpeta),
    );

    final tareas = await _descargarTareasPersonales();
    await almacen.reemplazarTareasDesdeServidor(
      uid,
      tareas,
      cola.idsPendientes(uid, TipoEntidadOffline.tarea),
    );

    final tags = await _descargarTagsPersonales();
    await almacen.reemplazarTags(uid, tags);
  }

  Future<List<NotaDto>> _descargarNotasPersonales() async {
    final todas = <NotaDto>[];
    var pagina = 1;
    while (true) {
      final resp = await apiClient.dio.get<Map<String, dynamic>>(
        '/notas',
        queryParameters: <String, dynamic>{'pagina': pagina, 'limite': 100},
      );
      final parsed = PaginaNotas.fromJson(
        resp.data ?? const <String, dynamic>{},
      );
      todas.addAll(parsed.datos);
      if (pagina >= parsed.totalPaginas || parsed.datos.isEmpty) break;
      pagina++;
    }
    return todas;
  }

  Future<List<CarpetaDto>> _descargarCarpetasPersonales() async {
    final resp = await apiClient.dio.get<List<dynamic>>('/carpetas');
    return (resp.data ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(CarpetaDto.fromJson)
        .toList(growable: false);
  }

  Future<List<TareaDto>> _descargarTareasPersonales() async {
    final todas = <TareaDto>[];
    var pagina = 1;
    while (true) {
      final resp = await apiClient.dio.get<Map<String, dynamic>>(
        '/tareas',
        queryParameters: <String, dynamic>{'pagina': pagina, 'limite': 100},
      );
      final parsed = PaginaTareas.fromJson(
        resp.data ?? const <String, dynamic>{},
      );
      todas.addAll(parsed.datos);
      if (pagina >= parsed.totalPaginas || parsed.datos.isEmpty) break;
      pagina++;
    }
    return todas;
  }

  Future<List<TagDto>> _descargarTagsPersonales() async {
    final todos = <TagDto>[];
    var pagina = 1;
    while (true) {
      final resp = await apiClient.dio.get<Map<String, dynamic>>(
        '/tags',
        queryParameters: <String, dynamic>{'pagina': pagina, 'limite': 100},
      );
      final parsed = PaginaTags.fromJson(
        resp.data ?? const <String, dynamic>{},
      );
      todos.addAll(parsed.datos);
      if (pagina >= parsed.totalPaginas || parsed.datos.isEmpty) break;
      pagina++;
    }
    return todos;
  }
}
