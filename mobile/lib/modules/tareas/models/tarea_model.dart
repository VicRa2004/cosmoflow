/// Estados de una tarea según el contrato OpenAPI del backend.
enum EstadoTarea {
  pendiente('pendiente', 'Pendiente'),
  enProgreso('en_progreso', 'En progreso'),
  enRevision('en_revision', 'En revisión'),
  completada('completada', 'Completada'),
  cancelada('cancelada', 'Cancelada');

  const EstadoTarea(this.valorApi, this.etiqueta);
  final String valorApi;
  final String etiqueta;

  bool get isAbierta =>
      this == EstadoTarea.pendiente ||
      this == EstadoTarea.enProgreso ||
      this == EstadoTarea.enRevision;

  static EstadoTarea fromValorApi(String? valor) {
    for (final estado in EstadoTarea.values) {
      if (estado.valorApi == valor) return estado;
    }
    return EstadoTarea.pendiente;
  }
}

/// Prioridades de una tarea según el contrato OpenAPI del backend.
enum PrioridadTarea {
  baja('baja', 'Baja'),
  media('media', 'Media'),
  alta('alta', 'Alta');

  const PrioridadTarea(this.valorApi, this.etiqueta);
  final String valorApi;
  final String etiqueta;

  static PrioridadTarea fromValorApi(String? valor) {
    for (final prioridad in PrioridadTarea.values) {
      if (prioridad.valorApi == valor) return prioridad;
    }
    return PrioridadTarea.media;
  }
}

/// Ordenamiento soportado en `GET /api/tareas`.
enum OrdenTareas {
  vencimiento('vencimiento', 'Vencimiento más próximo'),
  vencimientoDesc('vencimiento_desc', 'Vencimiento más lejano'),
  recientes('recientes', 'Más recientes'),
  antiguas('antiguas', 'Más antiguas');

  const OrdenTareas(this.valorApi, this.etiqueta);
  final String valorApi;
  final String etiqueta;
}

/// Subtarea dentro del checklist de una tarea.
class SubtareaDto {
  const SubtareaDto({this.id, required this.titulo, this.completada = false});

  final int? id;
  final String titulo;
  final bool completada;

  factory SubtareaDto.fromJson(Map<String, dynamic> json) {
    return SubtareaDto(
      id: (json['id'] as num?)?.toInt(),
      titulo: json['titulo'] as String? ?? '',
      completada: json['completada'] as bool? ?? false,
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
    'id': ?id,
    'titulo': titulo,
    'completada': completada,
  };
}

/// Recurrencias de una tarea según el contrato OpenAPI del backend.
enum RecurrenciaTarea {
  diaria('diaria', 'Diaria'),
  semanal('semanal', 'Semanal'),
  mensual('mensual', 'Mensual');

  const RecurrenciaTarea(this.valorApi, this.etiqueta);
  final String valorApi;
  final String etiqueta;

  static RecurrenciaTarea? fromValorApi(String? valor) {
    if (valor == null) return null;
    for (final recurrencia in RecurrenciaTarea.values) {
      if (recurrencia.valorApi == valor) return recurrencia;
    }
    return null;
  }
}

const Object _sinCambioTarea = Object();

/// DTO de Tarea (`TareaDto` en `schema.gen.ts`).
class TareaDto {
  const TareaDto({
    required this.id,
    required this.titulo,
    required this.contenido,
    required this.estado,
    required this.prioridad,
    this.fechaInicio,
    this.fechaVencimiento,
    this.color,
    this.isFijada = false,
    this.tagIds = const <int>[],
    this.responsableIds = const <int>[],
    this.asignadoPor = const <int, int>{},
    this.revisorIds = const <int>[],
    this.subtareas = const <SubtareaDto>[],
    this.organizacionId,
    this.equipoId,
    this.proyectoId,
    this.dependeDeId,
    this.bloqueada = false,
    this.recurrencia,
  });

  final int id;
  final String titulo;
  final String contenido;
  final EstadoTarea estado;
  final PrioridadTarea prioridad;
  final String? fechaInicio;
  final String? fechaVencimiento;
  final String? color;
  final bool isFijada;
  final List<int> tagIds;
  final List<int> responsableIds;
  final Map<int, int> asignadoPor;
  final List<int> revisorIds;
  final List<SubtareaDto> subtareas;
  final int? organizacionId;
  final int? equipoId;
  final int? proyectoId;
  final int? dependeDeId;
  final bool bloqueada;
  final RecurrenciaTarea? recurrencia;

  bool get esLocal => id < 0;

  bool get isCompartida => organizacionId != null;

  TareaDto copyWith({
    int? id,
    String? titulo,
    String? contenido,
    EstadoTarea? estado,
    PrioridadTarea? prioridad,
    Object? fechaInicio = _sinCambioTarea,
    Object? fechaVencimiento = _sinCambioTarea,
    Object? color = _sinCambioTarea,
    bool? isFijada,
    List<int>? tagIds,
    List<int>? responsableIds,
    Map<int, int>? asignadoPor,
    List<int>? revisorIds,
    List<SubtareaDto>? subtareas,
    Object? organizacionId = _sinCambioTarea,
    Object? equipoId = _sinCambioTarea,
    Object? proyectoId = _sinCambioTarea,
    Object? dependeDeId = _sinCambioTarea,
    bool? bloqueada,
    Object? recurrencia = _sinCambioTarea,
  }) {
    return TareaDto(
      id: id ?? this.id,
      titulo: titulo ?? this.titulo,
      contenido: contenido ?? this.contenido,
      estado: estado ?? this.estado,
      prioridad: prioridad ?? this.prioridad,
      fechaInicio: identical(fechaInicio, _sinCambioTarea)
          ? this.fechaInicio
          : fechaInicio as String?,
      fechaVencimiento: identical(fechaVencimiento, _sinCambioTarea)
          ? this.fechaVencimiento
          : fechaVencimiento as String?,
      color: identical(color, _sinCambioTarea) ? this.color : color as String?,
      isFijada: isFijada ?? this.isFijada,
      tagIds: tagIds ?? this.tagIds,
      responsableIds: responsableIds ?? this.responsableIds,
      asignadoPor: asignadoPor ?? this.asignadoPor,
      revisorIds: revisorIds ?? this.revisorIds,
      subtareas: subtareas ?? this.subtareas,
      organizacionId: identical(organizacionId, _sinCambioTarea)
          ? this.organizacionId
          : organizacionId as int?,
      equipoId: identical(equipoId, _sinCambioTarea)
          ? this.equipoId
          : equipoId as int?,
      proyectoId: identical(proyectoId, _sinCambioTarea)
          ? this.proyectoId
          : proyectoId as int?,
      dependeDeId: identical(dependeDeId, _sinCambioTarea)
          ? this.dependeDeId
          : dependeDeId as int?,
      bloqueada: bloqueada ?? this.bloqueada,
      recurrencia: identical(recurrencia, _sinCambioTarea)
          ? this.recurrencia
          : recurrencia as RecurrenciaTarea?,
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
    'id': id,
    'titulo': titulo,
    'contenido': contenido,
    'estado': estado.valorApi,
    'prioridad': prioridad.valorApi,
    'fechaInicio': fechaInicio,
    'fechaVencimiento': fechaVencimiento,
    'color': color,
    'isFijada': isFijada,
    'tagIds': tagIds,
    'responsableIds': responsableIds,
    'asignadoPor': <String, int>{
      for (final entry in asignadoPor.entries) '${entry.key}': entry.value,
    },
    'revisorIds': revisorIds,
    'subtareas': subtareas.map((s) => s.toJson()).toList(growable: false),
    'organizacionId': organizacionId,
    'equipoId': equipoId,
    'proyectoId': proyectoId,
    'dependeDeId': dependeDeId,
    'bloqueada': bloqueada,
    'recurrencia': recurrencia?.valorApi,
  };

  /// Solo las tareas de equipo o proyecto pasan por «En revisión» (igual que el backend/web).
  bool get tieneRevision => equipoId != null || proyectoId != null;

  /// Indica si `usuarioId` figura entre los revisores de esta tarea.
  bool esRevisor(int? usuarioId) =>
      usuarioId != null && revisorIds.contains(usuarioId);

  /// En equipo/proyecto, completar sin ser revisor envía la tarea a revisión («Entregar»).
  bool debeEntregarsePara(int? usuarioId) =>
      estado != EstadoTarea.completada &&
      estado != EstadoTarea.enRevision &&
      estado != EstadoTarea.cancelada &&
      tieneRevision &&
      !esRevisor(usuarioId);

  factory TareaDto.fromJson(Map<String, dynamic> json) {
    List<int> parsearListaIds(dynamic valor) {
      if (valor is List) {
        return valor.whereType<num>().map((e) => e.toInt()).toList();
      }
      return const <int>[];
    }

    Map<int, int> parsearAsignadoPor(dynamic valor) {
      if (valor is! Map) return const <int, int>{};
      final mapa = <int, int>{};
      valor.forEach((k, v) {
        final responsableId = k is num ? k.toInt() : int.tryParse('$k');
        final asignadorId = v is num ? v.toInt() : int.tryParse('$v');
        if (responsableId != null && asignadorId != null) {
          mapa[responsableId] = asignadorId;
        }
      });
      return mapa;
    }

    final rawSubtareas = json['subtareas'];
    final listaSubtareas = rawSubtareas is List
        ? rawSubtareas
              .whereType<Map<String, dynamic>>()
              .map(SubtareaDto.fromJson)
              .toList(growable: false)
        : const <SubtareaDto>[];

    return TareaDto(
      id: (json['id'] as num).toInt(),
      titulo: json['titulo'] as String? ?? '',
      contenido: json['contenido'] as String? ?? '',
      estado: EstadoTarea.fromValorApi(json['estado'] as String?),
      prioridad: PrioridadTarea.fromValorApi(json['prioridad'] as String?),
      fechaInicio: json['fechaInicio'] as String?,
      fechaVencimiento: json['fechaVencimiento'] as String?,
      color: json['color'] as String?,
      isFijada: json['isFijada'] as bool? ?? false,
      tagIds: parsearListaIds(json['tagIds']),
      responsableIds: parsearListaIds(json['responsableIds']),
      asignadoPor: parsearAsignadoPor(json['asignadoPor']),
      revisorIds: parsearListaIds(json['revisorIds']),
      subtareas: listaSubtareas,
      organizacionId: (json['organizacionId'] as num?)?.toInt(),
      equipoId: (json['equipoId'] as num?)?.toInt(),
      proyectoId: (json['proyectoId'] as num?)?.toInt(),
      dependeDeId: (json['dependeDeId'] as num?)?.toInt(),
      bloqueada: json['bloqueada'] as bool? ?? false,
      recurrencia: RecurrenciaTarea.fromValorApi(
        json['recurrencia'] as String?,
      ),
    );
  }
}

/// Respuesta paginada de `/api/tareas` y `/api/tareas/pendientes`.
class PaginaTareas {
  const PaginaTareas({
    required this.datos,
    required this.pagina,
    required this.totalPaginas,
    required this.totalElementos,
  });

  final List<TareaDto> datos;
  final int pagina;
  final int totalPaginas;
  final int totalElementos;

  factory PaginaTareas.fromJson(Map<String, dynamic> json) {
    final datosRaw = json['datos'];
    final lista = datosRaw is List
        ? datosRaw
              .whereType<Map<String, dynamic>>()
              .map(TareaDto.fromJson)
              .toList(growable: false)
        : const <TareaDto>[];

    return PaginaTareas(
      datos: lista,
      pagina: (json['pagina'] as num?)?.toInt() ?? 1,
      totalPaginas: (json['totalPaginas'] as num?)?.toInt() ?? 1,
      totalElementos: (json['totalElementos'] as num?)?.toInt() ?? lista.length,
    );
  }
}
