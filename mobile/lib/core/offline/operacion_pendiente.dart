import 'dart:math';

import 'package:dio/dio.dart';

/// Entidad soportada en modo sin conexión (ámbito personal).
enum TipoEntidadOffline {
  carpeta('carpeta', '/carpetas'),
  nota('nota', '/notas'),
  tarea('tarea', '/tareas');

  const TipoEntidadOffline(this.clave, this.rutaBase);
  final String clave;
  final String rutaBase;

  static TipoEntidadOffline desdeClave(String? valor) =>
      TipoEntidadOffline.values.firstWhere(
        (e) => e.clave == valor,
        orElse: () => TipoEntidadOffline.nota,
      );
}

/// Tipo de mutación encolada sin conexión.
enum TipoOperacionOffline {
  crear('crear'),
  actualizar('actualizar'),
  eliminar('eliminar');

  const TipoOperacionOffline(this.clave);
  final String clave;

  static TipoOperacionOffline desdeClave(String? valor) =>
      TipoOperacionOffline.values.firstWhere(
        (t) => t.clave == valor,
        orElse: () => TipoOperacionOffline.crear,
      );
}

/// Mutación pendiente hecha sin conexión sobre una carpeta, nota o tarea personal.
class OperacionPendiente {
  const OperacionPendiente({
    required this.usuarioId,
    required this.entidad,
    required this.tipo,
    required this.entidadId,
    required this.datos,
    required this.creadaEn,
    required this.clave,
  });

  /// Solo se envía con la sesión de quien la creó.
  final int usuarioId;
  final TipoEntidadOffline entidad;
  final TipoOperacionOffline tipo;

  /// ID en el servidor, o ID negativo temporal (`-1, -2...`) si se creó offline.
  final int entidadId;
  final Map<String, dynamic> datos;
  final DateTime creadaEn;

  /// `Idempotency-Key`: la misma en cada reintento para que el servidor no duplique.
  final String clave;

  String get titulo =>
      (datos['titulo'] as String?) ?? (datos['nombre'] as String?) ?? '';

  Options get opciones =>
      Options(headers: <String, String>{'Idempotency-Key': clave});

  OperacionPendiente copyWith({
    int? usuarioId,
    TipoEntidadOffline? entidad,
    TipoOperacionOffline? tipo,
    int? entidadId,
    Map<String, dynamic>? datos,
    DateTime? creadaEn,
    String? clave,
  }) => OperacionPendiente(
    usuarioId: usuarioId ?? this.usuarioId,
    entidad: entidad ?? this.entidad,
    tipo: tipo ?? this.tipo,
    entidadId: entidadId ?? this.entidadId,
    datos: datos ?? this.datos,
    creadaEn: creadaEn ?? this.creadaEn,
    clave: clave ?? this.clave,
  );

  factory OperacionPendiente.fromJson(Map<String, dynamic> json) {
    final rutaLegada = json['ruta'] as String?;
    final entidad = json['entidad'] != null
        ? TipoEntidadOffline.desdeClave(json['entidad'] as String?)
        : (rutaLegada == '/tareas'
              ? TipoEntidadOffline.tarea
              : rutaLegada == '/carpetas'
              ? TipoEntidadOffline.carpeta
              : TipoEntidadOffline.nota);
    return OperacionPendiente(
      usuarioId: (json['usuarioId'] as num).toInt(),
      entidad: entidad,
      tipo: TipoOperacionOffline.desdeClave(json['tipo'] as String?),
      entidadId: (json['entidadId'] as num?)?.toInt() ?? 0,
      datos: json['datos'] is Map
          ? Map<String, dynamic>.from(json['datos'] as Map)
          : const <String, dynamic>{},
      creadaEn: DateTime.parse(json['creadaEn'] as String),
      clave: json['clave'] as String? ?? nuevaClave(),
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
    'usuarioId': usuarioId,
    'entidad': entidad.clave,
    'tipo': tipo.clave,
    'entidadId': entidadId,
    'datos': datos,
    'creadaEn': creadaEn.toIso8601String(),
    'clave': clave,
  };

  static String nuevaClave() {
    final azar = Random.secure();
    return List<String>.generate(
      16,
      (_) => azar.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
  }
}

/// Compacta una nueva operación contra las ya pendientes del mismo usuario y
/// entidad para evitar envíos redundantes y respetar `null` explícitos.
List<OperacionPendiente> compactarOperaciones(
  List<OperacionPendiente> actuales,
  OperacionPendiente nueva,
) {
  final resultado = List<OperacionPendiente>.from(actuales);
  final indice = resultado.indexWhere(
    (op) =>
        op.usuarioId == nueva.usuarioId &&
        op.entidad == nueva.entidad &&
        op.entidadId == nueva.entidadId &&
        nueva.entidadId != 0,
  );

  if (indice < 0) {
    resultado.add(nueva);
    return resultado;
  }

  final previa = resultado[indice];

  if (previa.tipo == TipoOperacionOffline.crear &&
      nueva.tipo == TipoOperacionOffline.actualizar) {
    resultado[indice] = previa.copyWith(
      datos: <String, dynamic>{...previa.datos, ...nueva.datos},
    );
    return resultado;
  }

  if (previa.tipo == TipoOperacionOffline.crear &&
      nueva.tipo == TipoOperacionOffline.eliminar) {
    resultado.removeAt(indice);
    return resultado;
  }

  if (previa.tipo == TipoOperacionOffline.actualizar &&
      nueva.tipo == TipoOperacionOffline.actualizar) {
    resultado[indice] = previa.copyWith(
      datos: <String, dynamic>{...previa.datos, ...nueva.datos},
      creadaEn: nueva.creadaEn,
    );
    return resultado;
  }

  if (previa.tipo == TipoOperacionOffline.actualizar &&
      nueva.tipo == TipoOperacionOffline.eliminar) {
    resultado[indice] = nueva;
    return resultado;
  }

  resultado.add(nueva);
  return resultado;
}

/// Sustituye IDs locales negativos (`carpetaId`, `padreId`, `dependeDeId`) por
/// sus IDs reales en el servidor una vez creados durante el Push.
Map<String, dynamic> aplicarMapeoReferencias(
  Map<String, dynamic> datos,
  TipoEntidadOffline entidad,
  Map<int, int> mapaCarpetas,
  Map<int, int> mapaTareas,
) {
  final salida = Map<String, dynamic>.from(datos);
  if (entidad == TipoEntidadOffline.carpeta) {
    final padreId = (salida['padreId'] as num?)?.toInt();
    if (padreId != null && padreId < 0 && mapaCarpetas.containsKey(padreId)) {
      salida['padreId'] = mapaCarpetas[padreId];
    }
  } else if (entidad == TipoEntidadOffline.nota) {
    final carpetaId = (salida['carpetaId'] as num?)?.toInt();
    if (carpetaId != null &&
        carpetaId < 0 &&
        mapaCarpetas.containsKey(carpetaId)) {
      salida['carpetaId'] = mapaCarpetas[carpetaId];
    }
  } else if (entidad == TipoEntidadOffline.tarea) {
    final dependeDeId = (salida['dependeDeId'] as num?)?.toInt();
    if (dependeDeId != null &&
        dependeDeId < 0 &&
        mapaTareas.containsKey(dependeDeId)) {
      salida['dependeDeId'] = mapaTareas[dependeDeId];
    }
  }
  return salida;
}
