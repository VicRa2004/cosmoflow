import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../modules/notas/models/carpeta_model.dart';
import '../../modules/notas/models/nota_model.dart';
import '../../modules/tareas/models/tarea_model.dart';
import '../api/api_client.dart';
import 'almacen_local.dart';
import 'conectividad_service.dart';
import 'operacion_pendiente.dart';

typedef ListenerIdResuelto = void Function(
  TipoEntidadOffline entidad,
  int localId,
  int serverId,
);

/// Cola persistente de mutaciones sin conexión (carpetas, notas y tareas
/// personales) respaldada por [AlmacenLocal]. Se vacía en orden con [sincronizar].
class ColaSinConexion extends ChangeNotifier {
  ColaSinConexion({
    required this.apiClient,
    AlmacenLocal? almacen,
    this.conectividad,
  }) : almacen = almacen ?? MemoriaAlmacenLocal();

  static const String _claveLegada = 'cosmoflow_cola_sin_conexion';

  final ApiClient apiClient;
  final AlmacenLocal almacen;
  final ConectividadService? conectividad;

  final Map<int, List<OperacionPendiente>> _porUsuario =
      <int, List<OperacionPendiente>>{};
  final Map<int, int> _mapaCarpetas = <int, int>{};
  final Map<int, int> _mapaNotas = <int, int>{};
  final Map<int, int> _mapaTareas = <int, int>{};
  final List<ListenerIdResuelto> _listenersId = <ListenerIdResuelto>[];

  bool _sincronizando = false;
  bool get sincronizando => _sincronizando;

  /// Sin respuesta del servidor: sin red, DNS o timeout. Un 4xx/5xx no lo es.
  static bool esErrorDeRed(Object error) =>
      error is DioException && error.response == null;

  void agregarListenerIdResuelto(ListenerIdResuelto listener) {
    _listenersId.add(listener);
  }

  void quitarListenerIdResuelto(ListenerIdResuelto listener) {
    _listenersId.remove(listener);
  }

  void _notificarIdResuelto(
    TipoEntidadOffline entidad,
    int localId,
    int serverId,
  ) {
    for (final l in List<ListenerIdResuelto>.from(_listenersId)) {
      l(entidad, localId, serverId);
    }
  }

  List<OperacionPendiente> pendientesUsuario(int usuarioId) =>
      List<OperacionPendiente>.unmodifiable(
        _porUsuario[usuarioId] ?? const <OperacionPendiente>[],
      );

  List<OperacionPendiente> pendientesDeEntidad(
    int usuarioId,
    TipoEntidadOffline entidad,
  ) =>
      pendientesUsuario(usuarioId)
          .where((o) => o.entidad == entidad)
          .toList(growable: false);

  bool tienePendientes(int usuarioId) =>
      (_porUsuario[usuarioId] ?? const <OperacionPendiente>[]).isNotEmpty;

  bool esPendiente(int usuarioId, TipoEntidadOffline entidad, int id) =>
      pendientesUsuario(usuarioId)
          .any((o) => o.entidad == entidad && o.entidadId == id);

  Set<int> idsPendientes(int usuarioId, TipoEntidadOffline entidad) =>
      pendientesUsuario(usuarioId)
          .where((o) => o.entidad == entidad)
          .map((o) => o.entidadId)
          .toSet();

  int resolverId(TipoEntidadOffline entidad, int id) {
    if (id >= 0) return id;
    return switch (entidad) {
      TipoEntidadOffline.carpeta => _mapaCarpetas[id] ?? id,
      TipoEntidadOffline.nota => _mapaNotas[id] ?? id,
      TipoEntidadOffline.tarea => _mapaTareas[id] ?? id,
    };
  }

  /// Carga la cola persistida del usuario (y migra la cola legada si existe).
  Future<void> cargar([int? usuarioId]) async {
    await almacen.inicializar();
    final uid = usuarioId ?? apiClient.sesionStore.usuario?.id;
    if (uid == null) return;

    var cargadas = await almacen.leerOperaciones(uid);
    final legadas = await _migrarLegadas(uid);
    if (legadas.isNotEmpty) {
      for (final op in legadas) {
        cargadas = compactarOperaciones(cargadas, op);
      }
      await almacen.guardarOperaciones(uid, cargadas);
    }

    _porUsuario[uid] = cargadas;
    notifyListeners();
  }

  Future<List<OperacionPendiente>> _migrarLegadas(int uid) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_claveLegada);
      if (raw == null) return const <OperacionPendiente>[];
      final todas = (jsonDecode(raw) as List)
          .whereType<Map<String, dynamic>>()
          .map(OperacionPendiente.fromJson)
          .toList(growable: false);
      final delUsuario = todas.where((o) => o.usuarioId == uid).toList();
      final restantes = todas.where((o) => o.usuarioId != uid).toList();
      if (restantes.isEmpty) {
        await prefs.remove(_claveLegada);
      } else {
        await prefs.setString(
          _claveLegada,
          jsonEncode(restantes.map((o) => o.toJson()).toList()),
        );
      }
      return delUsuario;
    } catch (_) {
      return const <OperacionPendiente>[];
    }
  }

  /// Encola (compactando si ya había otra mutación del mismo registro) y persiste.
  Future<void> encolar(OperacionPendiente op) async {
    final actuales = _porUsuario[op.usuarioId] ?? const <OperacionPendiente>[];
    final nuevas = compactarOperaciones(actuales, op);
    _porUsuario[op.usuarioId] = nuevas;
    await almacen.guardarOperaciones(op.usuarioId, nuevas);
    notifyListeners();
  }

  /// Limpia en memoria (al cerrar sesión tras limpiar [almacen]).
  void limpiarEnMemoria(int usuarioId) {
    _porUsuario.remove(usuarioId);
    notifyListeners();
  }

  /// Envía en orden FIFO las operaciones pendientes del usuario actual.
  Future<int> sincronizar() async {
    final uid = apiClient.sesionStore.usuario?.id;
    if (_sincronizando || uid == null) return 0;
    _sincronizando = true;
    notifyListeners();

    var enviadas = 0;
    try {
      await cargar(uid);
      while (true) {
        final lista = _porUsuario[uid] ?? const <OperacionPendiente>[];
        if (lista.isEmpty) break;
        final op = lista.first;
        final continuar = await _procesarOperacion(uid, op);
        if (!continuar.seguir) break;
        if (continuar.contabilizar) enviadas++;

        final restantes = List<OperacionPendiente>.from(
          _porUsuario[uid] ?? const <OperacionPendiente>[],
        );
        if (restantes.isNotEmpty && identical(restantes.first, op)) {
          restantes.removeAt(0);
        } else {
          restantes.remove(op);
        }
        _porUsuario[uid] = restantes;
        await almacen.guardarOperaciones(uid, restantes);
        notifyListeners();
      }
    } finally {
      _sincronizando = false;
      notifyListeners();
    }
    return enviadas;
  }

  Future<({bool seguir, bool contabilizar})> _procesarOperacion(
    int uid,
    OperacionPendiente op,
  ) async {
    final idReal = resolverId(op.entidad, op.entidadId);
    final datos = aplicarMapeoReferencias(
      op.datos,
      op.entidad,
      _mapaCarpetas,
      _mapaTareas,
    );

    try {
      switch (op.tipo) {
        case TipoOperacionOffline.crear:
          final resp = await apiClient.dio.post<Map<String, dynamic>>(
            op.entidad.rutaBase,
            data: datos,
            options: op.opciones,
          );
          final body = resp.data;
          if (body != null) {
            await _registrarCreacionServidor(
              uid,
              op.entidad,
              op.entidadId,
              body,
            );
          }
          return (seguir: true, contabilizar: true);

        case TipoOperacionOffline.actualizar:
          if (idReal < 0) {
            // Si aún no tiene ID real, no debería ocurrir porque `crear` va antes.
            return (seguir: true, contabilizar: false);
          }
          final resp = await apiClient.dio.put<Map<String, dynamic>>(
            '${op.entidad.rutaBase}/$idReal',
            data: datos,
          );
          if (resp.data != null) {
            await _guardarDtoDesdeMapa(uid, op.entidad, resp.data!);
          }
          return (seguir: true, contabilizar: true);

        case TipoOperacionOffline.eliminar:
          if (idReal < 0) {
            return (seguir: true, contabilizar: false);
          }
          await apiClient.dio.delete<void>('${op.entidad.rutaBase}/$idReal');
          await _eliminarEnAlmacen(uid, op.entidad, idReal);
          return (seguir: true, contabilizar: true);
      }
    } on DioException catch (e) {
      if (esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return (seguir: false, contabilizar: false);
      }
      final status = e.response?.statusCode ?? 0;
      if (status == 404 && op.tipo == TipoOperacionOffline.eliminar) {
        await _eliminarEnAlmacen(uid, op.entidad, idReal);
        return (seguir: true, contabilizar: true);
      }
      if (status == 404 &&
          op.tipo == TipoOperacionOffline.actualizar &&
          (op.entidad == TipoEntidadOffline.nota ||
              op.entidad == TipoEntidadOffline.tarea)) {
        return _recrearTras404(uid, op, idReal, datos);
      }
      if (status == 401 || status == 409 || status >= 500) {
        return (seguir: false, contabilizar: false);
      }
      debugPrint(
        'Descartada ${op.entidad.clave} #${op.entidadId}: HTTP $status',
      );
      return (seguir: true, contabilizar: false);
    }
  }

  Future<({bool seguir, bool contabilizar})> _recrearTras404(
    int uid,
    OperacionPendiente op,
    int idAnterior,
    Map<String, dynamic> datosParciales,
  ) async {
    final payload = await _construirPayloadRecreacion(
      uid,
      op.entidad,
      idAnterior,
      datosParciales,
    );
    if (payload == null) return (seguir: true, contabilizar: false);
    try {
      final resp = await apiClient.dio.post<Map<String, dynamic>>(
        op.entidad.rutaBase,
        data: payload,
        options: op.opciones,
      );
      if (resp.data != null) {
        await _registrarCreacionServidor(
          uid,
          op.entidad,
          idAnterior,
          resp.data!,
        );
      }
      return (seguir: true, contabilizar: true);
    } on DioException catch (e) {
      if (esErrorDeRed(e)) {
        conectividad?.marcarSinRed();
        return (seguir: false, contabilizar: false);
      }
      final status = e.response?.statusCode ?? 0;
      if (status == 401 || status == 409 || status >= 500) {
        return (seguir: false, contabilizar: false);
      }
      return (seguir: true, contabilizar: false);
    }
  }

  Future<Map<String, dynamic>?> _construirPayloadRecreacion(
    int uid,
    TipoEntidadOffline entidad,
    int idAnterior,
    Map<String, dynamic> datos,
  ) async {
    if (entidad == TipoEntidadOffline.nota) {
      final local = await almacen.leerNota(uid, idAnterior);
      if (local == null) return null;
      return aplicarMapeoReferencias(
        <String, dynamic>{
          'titulo': local.titulo,
          'contenido': local.contenido,
          'color': local.color,
          'isFijada': local.isFijada,
          'tagIds': local.tagIds,
          'carpetaId': local.carpetaId,
          ...datos,
        },
        entidad,
        _mapaCarpetas,
        _mapaTareas,
      );
    }
    if (entidad == TipoEntidadOffline.tarea) {
      final local = await almacen.leerTarea(uid, idAnterior);
      if (local == null) return null;
      return aplicarMapeoReferencias(
        <String, dynamic>{
          'titulo': local.titulo,
          'contenido': local.contenido,
          'estado': local.estado.valorApi,
          'prioridad': local.prioridad.valorApi,
          'fechaInicio': local.fechaInicio,
          'fechaVencimiento': local.fechaVencimiento,
          'color': local.color,
          'isFijada': local.isFijada,
          'dependeDeId': local.dependeDeId,
          'recurrencia': local.recurrencia?.valorApi,
          'tagIds': local.tagIds,
          'subtareas': local.subtareas
              .map(
                (s) => <String, dynamic>{
                  'titulo': s.titulo,
                  'completada': s.completada,
                },
              )
              .toList(growable: false),
          ...datos,
        },
        entidad,
        _mapaCarpetas,
        _mapaTareas,
      );
    }
    return null;
  }

  Future<void> _registrarCreacionServidor(
    int uid,
    TipoEntidadOffline entidad,
    int idAnterior,
    Map<String, dynamic> body,
  ) async {
    switch (entidad) {
      case TipoEntidadOffline.carpeta:
        final dto = CarpetaDto.fromJson(body);
        await almacen.eliminarCarpeta(uid, idAnterior);
        await almacen.guardarCarpeta(uid, dto);
        if (idAnterior != dto.id) {
          _mapaCarpetas[idAnterior] = dto.id;
          await _actualizarReferenciasCarpetaLocal(uid, idAnterior, dto.id);
          _notificarIdResuelto(entidad, idAnterior, dto.id);
        }
      case TipoEntidadOffline.nota:
        final dto = NotaDto.fromJson(body);
        await almacen.eliminarNota(uid, idAnterior);
        await almacen.guardarNota(uid, dto);
        if (idAnterior != dto.id) {
          _mapaNotas[idAnterior] = dto.id;
          _notificarIdResuelto(entidad, idAnterior, dto.id);
        }
      case TipoEntidadOffline.tarea:
        final dto = TareaDto.fromJson(body);
        await almacen.eliminarTarea(uid, idAnterior);
        await almacen.guardarTarea(uid, dto);
        if (idAnterior != dto.id) {
          _mapaTareas[idAnterior] = dto.id;
          await _actualizarReferenciasTareaLocal(uid, idAnterior, dto.id);
          _notificarIdResuelto(entidad, idAnterior, dto.id);
        }
    }
  }

  Future<void> _actualizarReferenciasCarpetaLocal(
    int uid,
    int localId,
    int serverId,
  ) async {
    final subcarpetas = await almacen.leerCarpetas(uid);
    for (final c in subcarpetas) {
      if (c.padreId == localId) {
        await almacen.guardarCarpeta(uid, c.copyWith(padreId: serverId));
      }
    }
    final notas = await almacen.leerNotas(uid);
    for (final n in notas) {
      if (n.carpetaId == localId) {
        await almacen.guardarNota(uid, n.copyWith(carpetaId: serverId));
      }
    }
  }

  Future<void> _actualizarReferenciasTareaLocal(
    int uid,
    int localId,
    int serverId,
  ) async {
    final tareas = await almacen.leerTareas(uid);
    for (final t in tareas) {
      if (t.dependeDeId == localId) {
        await almacen.guardarTarea(uid, t.copyWith(dependeDeId: serverId));
      }
    }
  }

  Future<void> _guardarDtoDesdeMapa(
    int uid,
    TipoEntidadOffline entidad,
    Map<String, dynamic> body,
  ) async {
    switch (entidad) {
      case TipoEntidadOffline.carpeta:
        await almacen.guardarCarpeta(uid, CarpetaDto.fromJson(body));
      case TipoEntidadOffline.nota:
        await almacen.guardarNota(uid, NotaDto.fromJson(body));
      case TipoEntidadOffline.tarea:
        await almacen.guardarTarea(uid, TareaDto.fromJson(body));
    }
  }

  Future<void> _eliminarEnAlmacen(
    int uid,
    TipoEntidadOffline entidad,
    int id,
  ) async {
    switch (entidad) {
      case TipoEntidadOffline.carpeta:
        await almacen.eliminarCarpeta(uid, id);
      case TipoEntidadOffline.nota:
        await almacen.eliminarNota(uid, id);
      case TipoEntidadOffline.tarea:
        await almacen.eliminarTarea(uid, id);
    }
  }
}
