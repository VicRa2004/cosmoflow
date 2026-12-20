import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../../../core/offline/cola_sin_conexion.dart';
import '../../../core/offline/conectividad_service.dart';
import '../../../core/offline/notas_local_store.dart';
import '../../../core/offline/operacion_pendiente.dart';
import '../models/carpeta_model.dart';
import '../models/nota_model.dart';

/// Cliente de API para `/api/notas`, `/api/carpetas` y preferencia `ordenNotas`.
/// Cuando [local] está presente, las notas y carpetas personales (`proyectoId == null`)
/// funcionan con caché local y cola offline.
class NotasApi {
  const NotasApi({
    required this.apiClient,
    this.cola,
    this.local,
    this.conectividad,
  });

  final ApiClient apiClient;
  final ColaSinConexion? cola;
  final NotasLocalStore? local;
  final ConectividadService? conectividad;

  int? get _uid => apiClient.sesionStore.usuario?.id;

  bool get _sinRed =>
      apiClient.sesionStore.sinConexion ||
      (conectividad != null && !conectividad!.tieneRed);

  Set<int> _idsProtegidos(TipoEntidadOffline entidad) {
    final uid = _uid;
    if (cola == null || uid == null) return const <int>{};
    return cola!.idsPendientes(uid, entidad);
  }

  /// Obtiene las notas personales o de un proyecto (`GET /api/notas`).
  Future<PaginaNotas> obtenerTodos({
    int pagina = 1,
    int limite = 100,
    String? busqueda,
    String? titulo,
    int? tagId,
    int? carpetaId,
    bool? fijada,
    int? proyectoId,
  }) async {
    final uid = _uid;
    final usarLocal = proyectoId == null && local != null && uid != null;

    if (usarLocal && _sinRed) {
      if (titulo != null && titulo.trim().isNotEmpty) {
        final todas = await local!.listarNotas(uid, pagina: 1, limite: 500);
        final objetivo = titulo.trim().toLowerCase();
        final coincidencias = todas.datos
            .where((n) => n.titulo.trim().toLowerCase() == objetivo)
            .take(limite)
            .toList(growable: false);
        return PaginaNotas(
          datos: coincidencias,
          pagina: 1,
          totalPaginas: 1,
          totalElementos: coincidencias.length,
        );
      }
      return local!.listarNotas(
        uid,
        pagina: pagina,
        limite: limite,
        busqueda: busqueda,
        tagId: tagId,
        carpetaId: carpetaId,
        fijada: fijada,
      );
    }

    final query = <String, dynamic>{'pagina': pagina, 'limite': limite};
    if (busqueda != null && busqueda.trim().isNotEmpty) {
      query['busqueda'] = busqueda.trim();
    }
    if (titulo != null && titulo.trim().isNotEmpty) {
      query['titulo'] = titulo.trim();
    }
    if (tagId != null) query['tagId'] = tagId;
    if (carpetaId != null) query['carpetaId'] = carpetaId;
    if (fijada == true) query['fijada'] = 'true';
    if (proyectoId != null) query['proyectoId'] = proyectoId;

    try {
      final response = await apiClient.dio.get<Map<String, dynamic>>(
        '/notas',
        queryParameters: query,
      );
      conectividad?.marcarConRed();
      final resultado = PaginaNotas.fromJson(
        response.data ?? const <String, dynamic>{},
      );
      final sinFiltros =
          busqueda == null &&
          titulo == null &&
          tagId == null &&
          carpetaId == null &&
          fijada != true &&
          pagina == 1 &&
          resultado.totalPaginas == 1;
      if (usarLocal && sinFiltros) {
        await local!.almacen.reemplazarNotasDesdeServidor(
          uid,
          resultado.datos,
          _idsProtegidos(TipoEntidadOffline.nota),
        );
      }
      return resultado;
    } on DioException catch (e) {
      if (usarLocal && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.listarNotas(
          uid,
          pagina: pagina,
          limite: limite,
          busqueda: busqueda,
          tagId: tagId,
          carpetaId: carpetaId,
          fijada: fijada,
        );
      }
      rethrow;
    }
  }

  /// Carpetas personales o de un proyecto (`GET /api/carpetas`).
  Future<List<CarpetaDto>> obtenerCarpetas({int? proyectoId}) async {
    final uid = _uid;
    final usarLocal = proyectoId == null && local != null && uid != null;

    if (usarLocal && _sinRed) {
      return local!.listarCarpetas(uid);
    }

    try {
      final response = await apiClient.dio.get<List<dynamic>>(
        '/carpetas',
        queryParameters: proyectoId != null
            ? <String, dynamic>{'proyectoId': proyectoId}
            : null,
      );
      conectividad?.marcarConRed();
      final lista = (response.data ?? const <dynamic>[])
          .whereType<Map<String, dynamic>>()
          .map(CarpetaDto.fromJson)
          .toList(growable: false);
      if (usarLocal) {
        await local!.almacen.reemplazarCarpetasDesdeServidor(
          uid,
          lista,
          _idsProtegidos(TipoEntidadOffline.carpeta),
        );
      }
      return lista;
    } on DioException catch (e) {
      if (usarLocal && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.listarCarpetas(uid);
      }
      rethrow;
    }
  }

  /// Crea una carpeta personal o de un proyecto (`POST /api/carpetas`).
  Future<CarpetaDto> crearCarpeta({
    required String nombre,
    String? icono,
    String? color,
    int? padreId,
    int? proyectoId,
  }) async {
    final datos = <String, dynamic>{
      'nombre': nombre.trim(),
      if (icono != null && icono.trim().isNotEmpty) 'icono': icono.trim(),
      if (color != null && color.isNotEmpty) 'color': color,
      'padreId': ?padreId,
      'proyectoId': ?proyectoId,
    };
    final uid = _uid;
    final usarLocal = proyectoId == null && local != null && uid != null;
    if (usarLocal && (_sinRed || (padreId != null && padreId < 0))) {
      return local!.crearCarpetaLocal(uid, datos);
    }
    final clave = OperacionPendiente.nuevaClave();
    try {
      final response = await apiClient.dio.post<Map<String, dynamic>>(
        '/carpetas',
        data: datos,
        options: Options(headers: <String, String>{'Idempotency-Key': clave}),
      );
      conectividad?.marcarConRed();
      final dto = CarpetaDto.fromJson(response.data!);
      if (usarLocal) {
        await local!.almacen.guardarCarpeta(uid, dto);
      }
      return dto;
    } on DioException catch (e) {
      if (usarLocal && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.crearCarpetaLocal(uid, datos, claveIdempotencia: clave);
      }
      rethrow;
    }
  }

  /// Renombra, cambia color/icono o mueve una carpeta (`PUT /api/carpetas/{id}`).
  Future<CarpetaDto> actualizarCarpeta(
    int id, {
    String? nombre,
    String? icono,
    bool limpiarIcono = false,
    String? color,
    bool limpiarColor = false,
    int? padreId,
    bool actualizarPadre = false,
  }) async {
    final datos = <String, dynamic>{
      if (nombre != null) 'nombre': nombre.trim(),
      if (limpiarIcono)
        'icono': null
      else if (icono != null && icono.trim().isNotEmpty)
        'icono': icono.trim(),
      if (limpiarColor)
        'color': null
      else if (color != null && color.isNotEmpty)
        'color': color,
      if (actualizarPadre) 'padreId': padreId,
    };
    final uid = _uid;
    final enLocal = (local != null && uid != null)
        ? await local!.almacen.leerCarpeta(uid, id)
        : null;
    final esPersonalConocida = id < 0 || enLocal != null;

    if (local != null &&
        uid != null &&
        (id < 0 || (_sinRed && esPersonalConocida))) {
      return local!.actualizarCarpetaLocal(uid, id, datos);
    }

    try {
      final response = await apiClient.dio.put<Map<String, dynamic>>(
        '/carpetas/$id',
        data: datos,
      );
      conectividad?.marcarConRed();
      final dto = CarpetaDto.fromJson(response.data!);
      if (local != null && uid != null && esPersonalConocida) {
        await local!.almacen.guardarCarpeta(uid, dto);
      }
      return dto;
    } on DioException catch (e) {
      if (local != null &&
          uid != null &&
          esPersonalConocida &&
          ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.actualizarCarpetaLocal(uid, id, datos);
      }
      rethrow;
    }
  }

  /// Elimina una carpeta (`DELETE /api/carpetas/{id}`). Su contenido sube al padre.
  Future<void> eliminarCarpeta(int id) async {
    final uid = _uid;
    final enLocal = (local != null && uid != null)
        ? await local!.almacen.leerCarpeta(uid, id)
        : null;
    final esPersonalConocida = id < 0 || enLocal != null;

    if (local != null &&
        uid != null &&
        (id < 0 || (_sinRed && esPersonalConocida))) {
      await local!.eliminarCarpetaLocal(uid, id);
      return;
    }

    try {
      await apiClient.dio.delete<void>('/carpetas/$id');
      conectividad?.marcarConRed();
      if (local != null && uid != null && esPersonalConocida) {
        await local!.almacen.eliminarCarpeta(uid, id);
      }
    } on DioException catch (e) {
      if (local != null &&
          uid != null &&
          esPersonalConocida &&
          ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        await local!.eliminarCarpetaLocal(uid, id);
        return;
      }
      rethrow;
    }
  }

  /// Crea una nota nueva (`POST /api/notas`).
  Future<NotaDto?> crear({
    required String titulo,
    String contenido = '',
    String? color,
    bool isFijada = false,
    List<int> tagIds = const <int>[],
    int? carpetaId,
    int? proyectoId,
  }) async {
    final datos = <String, dynamic>{
      'titulo': titulo.trim(),
      'contenido': contenido,
      'color': (color != null && color.isNotEmpty) ? color : null,
      'isFijada': isFijada,
      'tagIds': tagIds,
      'carpetaId': carpetaId,
      'proyectoId': ?proyectoId,
    };
    final uid = _uid;
    final usarLocal = proyectoId == null && local != null && uid != null;
    final clave = OperacionPendiente.nuevaClave();

    if (usarLocal && (_sinRed || (carpetaId != null && carpetaId < 0))) {
      return local!.crearNotaLocal(uid, datos, claveIdempotencia: clave);
    }

    if (!usarLocal && _sinRed && cola != null && uid != null) {
      await cola!.encolar(
        OperacionPendiente(
          usuarioId: uid,
          entidad: TipoEntidadOffline.nota,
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
        '/notas',
        data: datos,
        options: Options(headers: <String, String>{'Idempotency-Key': clave}),
      );
      conectividad?.marcarConRed();
      final dto = NotaDto.fromJson(response.data!);
      if (usarLocal) {
        await local!.almacen.guardarNota(uid, dto);
      }
      return dto;
    } on DioException catch (e) {
      if (ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        if (usarLocal) {
          return local!.crearNotaLocal(uid, datos, claveIdempotencia: clave);
        }
        if (cola != null && uid != null) {
          await cola!.encolar(
            OperacionPendiente(
              usuarioId: uid,
              entidad: TipoEntidadOffline.nota,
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

  /// Actualiza una nota existente (`PUT /api/notas/{id}`).
  Future<NotaDto> actualizar(
    int id, {
    required String titulo,
    required String contenido,
    String? color,
    bool? isFijada,
    List<int> tagIds = const <int>[],
    int? carpetaId,
  }) => _actualizarParcial(id, <String, dynamic>{
    'titulo': titulo.trim(),
    'contenido': contenido,
    'color': (color != null && color.isNotEmpty) ? color : null,
    'isFijada': ?isFijada,
    'tagIds': tagIds,
    'carpetaId': carpetaId,
  });

  /// Fija o desfija una nota (`PUT /api/notas/{id}`).
  Future<NotaDto> alternarFijada(NotaDto nota) => _actualizarParcial(
    nota.id,
    <String, dynamic>{'isFijada': !nota.isFijada},
    conocidaPersonal: nota.proyectoId == null,
  );

  /// Mueve una nota a otra carpeta o a la raíz (`PUT /api/notas/{id}`).
  Future<NotaDto> moverNota(int id, int? carpetaId) =>
      _actualizarParcial(id, <String, dynamic>{'carpetaId': carpetaId});

  Future<NotaDto> _actualizarParcial(
    int id,
    Map<String, dynamic> datos, {
    bool? conocidaPersonal,
  }) async {
    final uid = _uid;
    final enLocal = (local != null && uid != null)
        ? await local!.obtenerNota(uid, id)
        : null;
    final esPersonal =
        id < 0 ||
        (enLocal != null && enLocal.proyectoId == null) ||
        (conocidaPersonal == true);

    if (local != null && uid != null && (id < 0 || (_sinRed && esPersonal))) {
      return local!.actualizarNotaLocal(uid, id, datos);
    }

    try {
      final response = await apiClient.dio.put<Map<String, dynamic>>(
        '/notas/$id',
        data: datos,
      );
      conectividad?.marcarConRed();
      final dto = NotaDto.fromJson(response.data!);
      if (local != null && uid != null && dto.proyectoId == null) {
        await local!.almacen.guardarNota(uid, dto);
      }
      return dto;
    } on DioException catch (e) {
      if (local != null &&
          uid != null &&
          esPersonal &&
          ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.actualizarNotaLocal(uid, id, datos);
      }
      rethrow;
    }
  }

  /// Duplica una nota en la misma carpeta y ámbito (`POST /api/notas/{id}/duplicar`).
  Future<NotaDto> duplicar(int id) async {
    final uid = _uid;
    final enLocal = (local != null && uid != null)
        ? await local!.obtenerNota(uid, id)
        : null;
    final esPersonal =
        id < 0 || (enLocal != null && enLocal.proyectoId == null);

    if (local != null && uid != null && (id < 0 || (_sinRed && esPersonal))) {
      return local!.duplicarNotaLocal(uid, id);
    }

    try {
      final response = await apiClient.dio.post<Map<String, dynamic>>(
        '/notas/$id/duplicar',
      );
      conectividad?.marcarConRed();
      final dto = NotaDto.fromJson(response.data!);
      if (local != null && uid != null && dto.proyectoId == null) {
        await local!.almacen.guardarNota(uid, dto);
      }
      return dto;
    } on DioException catch (e) {
      if (local != null &&
          uid != null &&
          esPersonal &&
          ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return local!.duplicarNotaLocal(uid, id);
      }
      rethrow;
    }
  }

  /// Una nota por id (`GET /api/notas/{id}`).
  Future<NotaDto> obtenerUno(int id) async {
    final uid = _uid;
    if (local != null && uid != null && (id < 0 || _sinRed)) {
      final cacheada = await local!.obtenerNota(uid, id);
      if (cacheada != null) return cacheada;
    }

    try {
      final response = await apiClient.dio.get<Map<String, dynamic>>(
        '/notas/$id',
      );
      conectividad?.marcarConRed();
      final dto = NotaDto.fromJson(response.data!);
      if (local != null &&
          uid != null &&
          dto.proyectoId == null &&
          !(cola?.esPendiente(uid, TipoEntidadOffline.nota, dto.id) ?? false)) {
        await local!.almacen.guardarNota(uid, dto);
      }
      return dto;
    } on DioException catch (e) {
      if (local != null && uid != null && ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        final cacheada = await local!.obtenerNota(uid, id);
        if (cacheada != null) return cacheada;
      }
      rethrow;
    }
  }

  /// Elimina una nota (`DELETE /api/notas/{id}`).
  Future<void> eliminar(int id) async {
    final uid = _uid;
    final enLocal = (local != null && uid != null)
        ? await local!.obtenerNota(uid, id)
        : null;
    final esPersonal =
        id < 0 || (enLocal != null && enLocal.proyectoId == null);

    if (local != null && uid != null && (id < 0 || (_sinRed && esPersonal))) {
      await local!.eliminarNotaLocal(uid, id);
      return;
    }

    try {
      await apiClient.dio.delete<void>('/notas/$id');
      conectividad?.marcarConRed();
      if (local != null && uid != null && esPersonal) {
        await local!.almacen.eliminarNota(uid, id);
      }
    } on DioException catch (e) {
      if (local != null &&
          uid != null &&
          esPersonal &&
          ColaSinConexion.esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        await local!.eliminarNotaLocal(uid, id);
        return;
      }
      rethrow;
    }
  }

  /// Backlinks: notas del mismo ámbito que enlazan a esta (`GET /api/notas/{id}/enlaces-entrantes`).
  Future<List<EnlaceEntranteDto>> obtenerEnlacesEntrantes(int id) async {
    final response = await apiClient.dio.get<List<dynamic>>(
      '/notas/$id/enlaces-entrantes',
    );
    conectividad?.marcarConRed();
    return (response.data ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(EnlaceEntranteDto.fromJson)
        .toList(growable: false);
  }

  /// Historial de versiones anteriores sin contenido (`GET /api/notas/{id}/versiones`).
  Future<List<VersionNotaIndiceDto>> obtenerVersiones(int id) async {
    final response = await apiClient.dio.get<List<dynamic>>(
      '/notas/$id/versiones',
    );
    conectividad?.marcarConRed();
    return (response.data ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(VersionNotaIndiceDto.fromJson)
        .toList(growable: false);
  }

  /// Contenido completo de una versión anterior (`GET /api/notas/{id}/versiones/{versionId}`).
  Future<VersionNotaDto> obtenerVersion(int id, int versionId) async {
    final response = await apiClient.dio.get<Map<String, dynamic>>(
      '/notas/$id/versiones/$versionId',
    );
    conectividad?.marcarConRed();
    return VersionNotaDto.fromJson(response.data!);
  }

  /// Restaura una versión anterior (`POST /api/notas/{id}/versiones/{versionId}/restaurar`).
  Future<NotaDto> restaurarVersion(int id, int versionId) async {
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/notas/$id/versiones/$versionId/restaurar',
    );
    conectividad?.marcarConRed();
    final dto = NotaDto.fromJson(response.data!);
    final uid = _uid;
    if (local != null && uid != null && dto.proyectoId == null) {
      await local!.almacen.guardarNota(uid, dto);
    }
    return dto;
  }

  /// Lee el orden preferido de notas desde `/api/preferencias`.
  Future<OrdenNotas> obtenerOrdenNotas() async {
    if (_sinRed) return OrdenNotas.nombre;
    try {
      final response = await apiClient.dio.get<Map<String, dynamic>>(
        '/preferencias',
      );
      return OrdenNotas.desdeApi(response.data?['ordenNotas'] as String?);
    } catch (_) {
      return OrdenNotas.nombre;
    }
  }

  /// Guarda el orden preferido de notas en `/api/preferencias`.
  Future<void> guardarOrdenNotas(OrdenNotas orden) async {
    if (_sinRed) return;
    try {
      await apiClient.dio.put<Map<String, dynamic>>(
        '/preferencias',
        data: <String, dynamic>{'ordenNotas': orden.valorApi},
      );
    } catch (_) {
      // Preferencia de interfaz: no bloquea si falla la red.
    }
  }
}
