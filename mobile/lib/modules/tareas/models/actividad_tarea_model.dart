/// Entrada del historial de actividad de una tarea (`GET /api/tareas/{id}/actividad`).
class EntradaActividadDto {
  const EntradaActividadDto({
    required this.id,
    required this.evento,
    required this.datos,
    required this.ocurridoEn,
    this.actorId,
  });

  final int id;
  final String evento;
  final Map<String, dynamic> datos;
  final int? actorId;
  final DateTime ocurridoEn;

  factory EntradaActividadDto.fromJson(Map<String, dynamic> json) =>
      EntradaActividadDto(
        id: (json['id'] as num).toInt(),
        evento: json['evento'] as String? ?? '',
        datos: json['datos'] is Map<String, dynamic>
            ? json['datos'] as Map<String, dynamic>
            : const <String, dynamic>{},
        actorId: (json['actorId'] as num?)?.toInt(),
        ocurridoEn:
            DateTime.tryParse(json['ocurridoEn'] as String? ?? '') ??
            DateTime.now(),
      );
}

Map<int, String> _textosPorId(Object? json) => <int, String>{
  if (json is Map)
    for (final e in json.entries)
      if (int.tryParse('${e.key}') case final int id when e.value is String)
        id: e.value as String,
};

/// Respuesta paginada por cursor de `GET /api/tareas/{id}/actividad` y
/// `GET /api/tareas/actividad`.
class PaginaActividadTarea {
  const PaginaActividadTarea({
    required this.datos,
    required this.nombres,
    required this.hayMas,
    this.tareas = const <int, String>{},
  });

  final List<EntradaActividadDto> datos;
  final Map<int, String> nombres;
  final bool hayMas;

  /// Títulos por id; solo en la actividad de una organización.
  final Map<int, String> tareas;

  factory PaginaActividadTarea.fromJson(Map<String, dynamic> json) {
    final datosRaw = json['datos'];
    final lista = datosRaw is List
        ? datosRaw
              .whereType<Map<String, dynamic>>()
              .map(EntradaActividadDto.fromJson)
              .toList(growable: false)
        : const <EntradaActividadDto>[];
    return PaginaActividadTarea(
      datos: lista,
      nombres: _textosPorId(json['nombres']),
      tareas: _textosPorId(json['tareas']),
      hayMas: json['hayMas'] as bool? ?? false,
    );
  }
}

/// Describe en español una entrada del historial de actividad de una tarea.
String describirActividad(
  EntradaActividadDto entrada,
  Map<int, String> nombres,
) {
  final actor = entrada.actorId != null
      ? (nombres[entrada.actorId!] ?? 'Alguien')
      : 'Sistema';
  final d = entrada.datos;
  return switch (entrada.evento) {
    'tarea.creada' => '$actor creó la tarea',
    'tarea.actualizada' => '$actor actualizó la tarea',
    'tarea.estadoCambiado' => _estadoCambiado(actor, d),
    'tarea.responsablesAsignados' => '$actor actualizó los responsables',
    'tarea.movida' => '$actor movió la tarea',
    'tarea.eliminada' => '$actor eliminó la tarea',
    'tarea.restaurada' => '$actor restauró la tarea',
    'tarea.comentada' => '$actor añadió un comentario',
    _ => '$actor registró un cambio',
  };
}

String _estadoCambiado(String actor, Map<String, dynamic> d) {
  final nuevo = _etiquetaEstado(d['nuevo'] as String?);
  if (nuevo == null) return '$actor cambió el estado';
  return '$actor cambió el estado a «$nuevo»';
}

String? _etiquetaEstado(String? valor) => switch (valor) {
  'pendiente' => 'Pendiente',
  'en_progreso' => 'En progreso',
  'en_revision' => 'En revisión',
  'completada' => 'Completada',
  'cancelada' => 'Cancelada',
  _ => null,
};

/// «22/12/2026 · 09:05» en hora local.
String formatoFechaActividad(DateTime fecha) {
  final local = fecha.toLocal();
  final d = local.day.toString().padLeft(2, '0');
  final m = local.month.toString().padLeft(2, '0');
  final h = local.hour.toString().padLeft(2, '0');
  final min = local.minute.toString().padLeft(2, '0');
  return '$d/$m/${local.year} · $h:$min';
}
