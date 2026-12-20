import 'carpeta_model.dart';

const Object _sinCambioNota = Object();

/// DTO de Nota (`NotaDto` en `schema.gen.ts`).
class NotaDto {
  const NotaDto({
    required this.id,
    required this.titulo,
    required this.contenido,
    this.color,
    this.isFijada = false,
    this.tagIds = const <int>[],
    this.proyectoId,
    this.carpetaId,
    this.createdAt,
    this.updatedAt,
  });

  final int id;
  final String titulo;
  final String contenido;
  final String? color;
  final bool isFijada;
  final List<int> tagIds;
  final int? proyectoId;
  final int? carpetaId;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  bool get esLocal => id < 0;

  NotaDto copyWith({
    int? id,
    String? titulo,
    String? contenido,
    Object? color = _sinCambioNota,
    bool? isFijada,
    List<int>? tagIds,
    Object? proyectoId = _sinCambioNota,
    Object? carpetaId = _sinCambioNota,
    Object? createdAt = _sinCambioNota,
    Object? updatedAt = _sinCambioNota,
  }) {
    return NotaDto(
      id: id ?? this.id,
      titulo: titulo ?? this.titulo,
      contenido: contenido ?? this.contenido,
      color: identical(color, _sinCambioNota) ? this.color : color as String?,
      isFijada: isFijada ?? this.isFijada,
      tagIds: tagIds ?? this.tagIds,
      proyectoId: identical(proyectoId, _sinCambioNota)
          ? this.proyectoId
          : proyectoId as int?,
      carpetaId: identical(carpetaId, _sinCambioNota)
          ? this.carpetaId
          : carpetaId as int?,
      createdAt: identical(createdAt, _sinCambioNota)
          ? this.createdAt
          : createdAt as DateTime?,
      updatedAt: identical(updatedAt, _sinCambioNota)
          ? this.updatedAt
          : updatedAt as DateTime?,
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
    'id': id,
    'titulo': titulo,
    'contenido': contenido,
    'color': color,
    'isFijada': isFijada,
    'tagIds': tagIds,
    'proyectoId': proyectoId,
    'carpetaId': carpetaId,
    'createdAt': createdAt?.toIso8601String(),
    'updatedAt': updatedAt?.toIso8601String(),
  };

  factory NotaDto.fromJson(Map<String, dynamic> json) {
    final tagIdsRaw = json['tagIds'];
    final listaTags = tagIdsRaw is List
        ? tagIdsRaw.whereType<num>().map((e) => e.toInt()).toList()
        : const <int>[];

    return NotaDto(
      id: (json['id'] as num).toInt(),
      titulo: json['titulo'] as String? ?? '',
      contenido: json['contenido'] as String? ?? '',
      color: json['color'] as String?,
      isFijada: json['isFijada'] as bool? ?? false,
      tagIds: listaTags,
      proyectoId: (json['proyectoId'] as num?)?.toInt(),
      carpetaId: (json['carpetaId'] as num?)?.toInt(),
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? ''),
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? ''),
    );
  }
}

/// Ordena notas poniendo siempre las fijadas arriba y el resto según [orden].
List<NotaDto> ordenarNotas(List<NotaDto> lista, OrdenNotas orden) {
  final copia = List<NotaDto>.from(lista);
  copia.sort((a, b) {
    if (a.isFijada != b.isFijada) return a.isFijada ? -1 : 1;
    return switch (orden) {
      OrdenNotas.nombre => a.titulo.toLowerCase().compareTo(
        b.titulo.toLowerCase(),
      ),
      OrdenNotas.creada => (b.createdAt ?? DateTime(0)).compareTo(
        a.createdAt ?? DateTime(0),
      ),
      OrdenNotas.modificada => (b.updatedAt ?? DateTime(0)).compareTo(
        a.updatedAt ?? DateTime(0),
      ),
    };
  });
  return copia;
}

/// Respuesta paginada de `GET /api/notas`.
class PaginaNotas {
  const PaginaNotas({
    required this.datos,
    required this.pagina,
    required this.totalPaginas,
    required this.totalElementos,
  });

  final List<NotaDto> datos;
  final int pagina;
  final int totalPaginas;
  final int totalElementos;

  factory PaginaNotas.fromJson(Map<String, dynamic> json) {
    final datosRaw = json['datos'];
    final lista = datosRaw is List
        ? datosRaw
              .whereType<Map<String, dynamic>>()
              .map(NotaDto.fromJson)
              .toList(growable: false)
        : const <NotaDto>[];

    return PaginaNotas(
      datos: lista,
      pagina: (json['pagina'] as num?)?.toInt() ?? 1,
      totalPaginas: (json['totalPaginas'] as num?)?.toInt() ?? 1,
      totalElementos: (json['totalElementos'] as num?)?.toInt() ?? lista.length,
    );
  }
}

/// Nota que enlaza a la nota actual mediante `[[wikilink]]` (`GET /api/notas/{id}/enlaces-entrantes`).
class EnlaceEntranteDto {
  const EnlaceEntranteDto({required this.id, required this.titulo});

  final int id;
  final String titulo;

  factory EnlaceEntranteDto.fromJson(Map<String, dynamic> json) =>
      EnlaceEntranteDto(
        id: (json['id'] as num).toInt(),
        titulo: json['titulo'] as String? ?? '',
      );
}

/// Entrada del historial de una nota sin contenido (`GET /api/notas/{id}/versiones`).
class VersionNotaIndiceDto {
  const VersionNotaIndiceDto({
    required this.id,
    required this.titulo,
    required this.editadaEn,
  });

  final int id;
  final String titulo;
  final DateTime editadaEn;

  factory VersionNotaIndiceDto.fromJson(Map<String, dynamic> json) =>
      VersionNotaIndiceDto(
        id: (json['id'] as num).toInt(),
        titulo: json['titulo'] as String? ?? '',
        editadaEn:
            DateTime.tryParse(json['editadaEn'] as String? ?? '') ??
            DateTime.now(),
      );
}

/// Detalle completo de una versión anterior (`GET /api/notas/{id}/versiones/{versionId}`).
class VersionNotaDto {
  const VersionNotaDto({
    required this.id,
    required this.titulo,
    required this.editadaEn,
    required this.contenido,
  });

  final int id;
  final String titulo;
  final DateTime editadaEn;
  final String contenido;

  factory VersionNotaDto.fromJson(Map<String, dynamic> json) => VersionNotaDto(
    id: (json['id'] as num).toInt(),
    titulo: json['titulo'] as String? ?? '',
    editadaEn:
        DateTime.tryParse(json['editadaEn'] as String? ?? '') ?? DateTime.now(),
    contenido: json['contenido'] as String? ?? '',
  );
}
