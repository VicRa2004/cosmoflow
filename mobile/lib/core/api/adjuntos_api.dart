import 'dart:typed_data';

import 'package:dio/dio.dart';

import 'api_client.dart';

/// Límite de tamaño de imagen aceptado por el backend (`POST /api/adjuntos`).
const int adjuntoMaxBytes = 5 * 1024 * 1024;

/// DTO de respuesta de `POST /api/adjuntos`.
class AdjuntoDto {
  const AdjuntoDto({
    required this.id,
    required this.url,
    required this.tipo,
    required this.bytes,
  });

  final int id;
  final String url;
  final String tipo;
  final int bytes;

  factory AdjuntoDto.fromJson(Map<String, dynamic> json) {
    return AdjuntoDto(
      id: (json['id'] as num).toInt(),
      url: json['url'] as String? ?? '',
      tipo: json['tipo'] as String? ?? 'image/png',
      bytes: (json['bytes'] as num?)?.toInt() ?? 0,
    );
  }
}

/// Archivo adjunto a una tarea o nota (`/api/{tareas|notas}/{id}/archivos`).
class ArchivoDto {
  const ArchivoDto({
    required this.id,
    required this.nombre,
    required this.tipo,
    required this.bytes,
    required this.url,
    required this.autorNombre,
    required this.createdAt,
  });

  final int id;
  final String nombre;
  final String tipo;
  final int bytes;
  final String url;
  final String autorNombre;
  final DateTime? createdAt;

  factory ArchivoDto.fromJson(Map<String, dynamic> json) {
    return ArchivoDto(
      id: (json['id'] as num).toInt(),
      nombre: json['nombre'] as String? ?? 'archivo',
      tipo: json['tipo'] as String? ?? 'application/octet-stream',
      bytes: (json['bytes'] as num?)?.toInt() ?? 0,
      url: json['url'] as String? ?? '',
      autorNombre:
          (json['autor'] as Map<String, dynamic>?)?['nombre'] as String? ?? '',
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? ''),
    );
  }
}

/// Extensiones que admite el backend para los archivos adjuntos (`tipoArchivo.ts`).
const List<String> extensionesArchivo = <String>[
  'txt', 'md', 'csv', 'tsv', 'json', 'sql', 'log', 'xml', 'yaml', 'yml', //
  'pdf', 'zip', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'doc', 'xls',
  'ppt', 'png', 'jpg', 'jpeg', 'webp',
];

/// Referencia a un adjunto embebido en Markdown (`![alt](/api/adjuntos/12)`).
class AdjuntoReferencia {
  const AdjuntoReferencia({
    required this.id,
    required this.url,
    required this.alt,
  });

  final int id;
  final String url;
  final String alt;
}

final RegExp _patronAdjuntoMarkdown = RegExp(
  r'!\[([^\]]*)\]\((/api/adjuntos/(\d+))\)',
);

/// Extrae todas las referencias a `/api/adjuntos/{id}` de un texto Markdown.
List<AdjuntoReferencia> extraerAdjuntosMarkdown(String markdown) {
  final encontrados = <AdjuntoReferencia>[];
  final vistos = <String>{};
  for (final m in _patronAdjuntoMarkdown.allMatches(markdown)) {
    final alt = m.group(1) ?? '';
    final url = m.group(2)!;
    final id = int.tryParse(m.group(3) ?? '');
    if (id == null || !vistos.add(url)) continue;
    encontrados.add(AdjuntoReferencia(id: id, url: url, alt: alt));
  }
  return encontrados;
}

/// Añade la referencia Markdown de un adjunto al final del contenido.
String agregarAdjuntoAMarkdown(
  String contenido,
  AdjuntoDto adjunto, {
  String alt = 'Imagen',
}) {
  final limpioAlt = alt.replaceAll('[', '').replaceAll(']', '').trim();
  final etiqueta = limpioAlt.isEmpty ? 'Imagen' : limpioAlt;
  final linea = '![$etiqueta](${adjunto.url})';
  final base = contenido.trimRight();
  if (base.isEmpty) return linea;
  return '$base\n\n$linea';
}

/// Elimina del contenido Markdown las referencias al adjunto con [url].
/// Al guardar la tarea, el backend limpia los adjuntos huérfanos.
String quitarAdjuntoDeMarkdown(String contenido, String url) {
  final escapada = RegExp.escape(url);
  final patron = RegExp(r'!\[[^\]]*\]\(' + escapada + r'\)[ \t]*\n?');
  return contenido
      .replaceAll(patron, '')
      .replaceAll(RegExp(r'\n{3,}'), '\n\n')
      .trim();
}

/// Cliente de API para `/api/adjuntos`.
class AdjuntosApi {
  AdjuntosApi({required this.apiClient});

  final ApiClient apiClient;
  final Map<String, Future<Uint8List>> _cacheDescargas =
      <String, Future<Uint8List>>{};

  /// Sube una imagen (PNG, JPEG o WebP, máx. 5 MB) a `POST /api/adjuntos`.
  Future<AdjuntoDto> subir({
    required Uint8List bytes,
    required String nombreArchivo,
    int? organizacionId,
    int? equipoId,
    int? proyectoId,
  }) async {
    final query = <String, dynamic>{
      if (proyectoId != null)
        'proyectoId': proyectoId
      else if (equipoId != null)
        'equipoId': equipoId
      else
        'organizacionId': ?organizacionId,
    };
    final formData = FormData.fromMap(<String, dynamic>{
      'archivo': MultipartFile.fromBytes(bytes, filename: nombreArchivo),
    });
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/adjuntos',
      data: formData,
      queryParameters: query.isEmpty ? null : query,
      options: Options(contentType: 'multipart/form-data'),
    );
    return AdjuntoDto.fromJson(response.data!);
  }

  /// Descarga los bytes de un adjunto privado (`/api/adjuntos/{id}`) con Bearer.
  Future<Uint8List> descargar(String url) {
    return _cacheDescargas.putIfAbsent(url, () async {
      final ruta = url.replaceFirst(RegExp(r'^/api'), '');
      try {
        final response = await apiClient.dio.get<List<int>>(
          ruta,
          options: Options(responseType: ResponseType.bytes),
        );
        return Uint8List.fromList(response.data ?? const <int>[]);
      } catch (_) {
        _cacheDescargas.remove(url);
        rethrow;
      }
    });
  }

  /// Archivos de `recurso` (`tareas` o `notas`) [id], los más recientes primero.
  Future<List<ArchivoDto>> listarArchivos(String recurso, int id) async {
    final response = await apiClient.dio.get<List<dynamic>>(
      '/$recurso/$id/archivos',
    );
    return (response.data ?? const <dynamic>[])
        .map((e) => ArchivoDto.fromJson(e as Map<String, dynamic>))
        .toList(growable: false);
  }

  /// Adjunta un archivo a la tarea o nota; [onProgreso] va de 0 a 1.
  Future<ArchivoDto> subirArchivo(
    String recurso,
    int id, {
    required Uint8List bytes,
    required String nombre,
    void Function(double fraccion)? onProgreso,
  }) async {
    final formData = FormData.fromMap(<String, dynamic>{
      'archivo': MultipartFile.fromBytes(bytes, filename: nombre),
    });
    final response = await apiClient.dio.post<Map<String, dynamic>>(
      '/$recurso/$id/archivos',
      data: formData,
      options: Options(contentType: 'multipart/form-data'),
      onSendProgress: (enviados, total) {
        if (total > 0) onProgreso?.call(enviados / total);
      },
    );
    return ArchivoDto.fromJson(response.data!);
  }

  /// Bytes de un archivo adjunto, sin caché (pueden ser grandes).
  Future<Uint8List> descargarArchivo(ArchivoDto archivo) async {
    final response = await apiClient.dio.get<List<int>>(
      archivo.url.replaceFirst(RegExp(r'^/api'), ''),
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(response.data ?? const <int>[]);
  }

  Future<void> eliminarArchivo(ArchivoDto archivo) async {
    await apiClient.dio.delete<void>(
      archivo.url.replaceFirst(RegExp(r'^/api'), ''),
    );
  }
}
