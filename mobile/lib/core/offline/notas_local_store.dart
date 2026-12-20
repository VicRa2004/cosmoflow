import '../../modules/notas/models/carpeta_model.dart';
import '../../modules/notas/models/nota_model.dart';
import 'almacen_local.dart';
import 'cola_sin_conexion.dart';
import 'operacion_pendiente.dart';

/// Lectura, filtrado y mutaciones locales para notas y carpetas personales.
class NotasLocalStore {
  const NotasLocalStore({required this.almacen, required this.cola});

  final AlmacenLocal almacen;
  final ColaSinConexion cola;

  Future<PaginaNotas> listarNotas(
    int usuarioId, {
    int pagina = 1,
    int limite = 100,
    String? busqueda,
    int? tagId,
    int? carpetaId,
    bool? fijada,
  }) async {
    final todas = await almacen.leerNotas(usuarioId);
    final q = busqueda?.trim().toLowerCase() ?? '';
    final filtradas = todas.where((n) {
      if (n.proyectoId != null) return false;
      if (carpetaId != null && n.carpetaId != carpetaId) return false;
      if (fijada == true && !n.isFijada) return false;
      if (tagId != null && !n.tagIds.contains(tagId)) return false;
      if (q.isNotEmpty) {
        final enTitulo = n.titulo.toLowerCase().contains(q);
        final enContenido = n.contenido.toLowerCase().contains(q);
        if (!enTitulo && !enContenido) return false;
      }
      return true;
    }).toList();

    filtradas.sort((a, b) {
      if (a.isFijada != b.isFijada) return a.isFijada ? -1 : 1;
      final fa = a.updatedAt ?? a.createdAt ?? DateTime(0);
      final fb = b.updatedAt ?? b.createdAt ?? DateTime(0);
      final cmp = fb.compareTo(fa);
      if (cmp != 0) return cmp;
      return b.id.compareTo(a.id);
    });

    final total = filtradas.length;
    final inicio = ((pagina - 1) * limite).clamp(0, total);
    final fin = (inicio + limite).clamp(0, total);
    final totalPaginas = total == 0 ? 1 : ((total + limite - 1) ~/ limite);

    return PaginaNotas(
      datos: filtradas.sublist(inicio, fin),
      pagina: pagina,
      totalPaginas: totalPaginas,
      totalElementos: total,
    );
  }

  Future<NotaDto?> obtenerNota(int usuarioId, int id) =>
      almacen.leerNota(usuarioId, id);

  Future<List<CarpetaDto>> listarCarpetas(int usuarioId) async {
    final carpetas = await almacen.leerCarpetas(usuarioId);
    final ordenadas = List<CarpetaDto>.from(carpetas);
    ordenadas.sort(
      (a, b) => a.nombre.toLowerCase().compareTo(b.nombre.toLowerCase()),
    );
    return ordenadas;
  }

  Future<NotaDto> crearNotaLocal(
    int usuarioId,
    Map<String, dynamic> datos, {
    String? claveIdempotencia,
  }) async {
    final ahora = DateTime.now();
    final id = await almacen.siguienteIdLocal();
    final tagIdsRaw = datos['tagIds'];
    final tagIds = tagIdsRaw is List
        ? tagIdsRaw.whereType<num>().map((e) => e.toInt()).toList()
        : const <int>[];
    final nota = NotaDto(
      id: id,
      titulo: datos['titulo'] as String? ?? '',
      contenido: datos['contenido'] as String? ?? '',
      color: datos['color'] as String?,
      isFijada: datos['isFijada'] as bool? ?? false,
      tagIds: tagIds,
      carpetaId: (datos['carpetaId'] as num?)?.toInt(),
      createdAt: ahora,
      updatedAt: ahora,
    );
    await almacen.guardarNota(usuarioId, nota);
    await cola.encolar(
      OperacionPendiente(
        usuarioId: usuarioId,
        entidad: TipoEntidadOffline.nota,
        tipo: TipoOperacionOffline.crear,
        entidadId: id,
        datos: Map<String, dynamic>.from(datos),
        creadaEn: ahora,
        clave: claveIdempotencia ?? OperacionPendiente.nuevaClave(),
      ),
    );
    return nota;
  }

  Future<NotaDto> actualizarNotaLocal(
    int usuarioId,
    int id,
    Map<String, dynamic> datos,
  ) async {
    final actual =
        await almacen.leerNota(usuarioId, id) ??
        NotaDto(id: id, titulo: '', contenido: '');
    final ahora = DateTime.now();
    final actualizada = actual.copyWith(
      titulo: datos.containsKey('titulo')
          ? datos['titulo'] as String
          : actual.titulo,
      contenido: datos.containsKey('contenido')
          ? datos['contenido'] as String
          : actual.contenido,
      color: datos.containsKey('color') ? datos['color'] : actual.color,
      isFijada: datos.containsKey('isFijada')
          ? (datos['isFijada'] as bool? ?? actual.isFijada)
          : actual.isFijada,
      tagIds: datos.containsKey('tagIds')
          ? (datos['tagIds'] as List)
                .whereType<num>()
                .map((e) => e.toInt())
                .toList()
          : actual.tagIds,
      carpetaId: datos.containsKey('carpetaId')
          ? (datos['carpetaId'] as num?)?.toInt()
          : actual.carpetaId,
      updatedAt: ahora,
    );
    await almacen.guardarNota(usuarioId, actualizada);
    await cola.encolar(
      OperacionPendiente(
        usuarioId: usuarioId,
        entidad: TipoEntidadOffline.nota,
        tipo: TipoOperacionOffline.actualizar,
        entidadId: id,
        datos: Map<String, dynamic>.from(datos),
        creadaEn: ahora,
        clave: OperacionPendiente.nuevaClave(),
      ),
    );
    return actualizada;
  }

  Future<NotaDto> duplicarNotaLocal(int usuarioId, int id) async {
    final original = await almacen.leerNota(usuarioId, id);
    if (original == null) {
      throw StateError('Nota #$id no encontrada en caché local');
    }
    return crearNotaLocal(usuarioId, <String, dynamic>{
      'titulo': '${original.titulo} (copia)',
      'contenido': original.contenido,
      'color': original.color,
      'isFijada': original.isFijada,
      'tagIds': original.tagIds,
      'carpetaId': original.carpetaId,
    });
  }

  Future<void> eliminarNotaLocal(int usuarioId, int id) async {
    await almacen.eliminarNota(usuarioId, id);
    await cola.encolar(
      OperacionPendiente(
        usuarioId: usuarioId,
        entidad: TipoEntidadOffline.nota,
        tipo: TipoOperacionOffline.eliminar,
        entidadId: id,
        datos: const <String, dynamic>{},
        creadaEn: DateTime.now(),
        clave: OperacionPendiente.nuevaClave(),
      ),
    );
  }

  Future<CarpetaDto> crearCarpetaLocal(
    int usuarioId,
    Map<String, dynamic> datos, {
    String? claveIdempotencia,
  }) async {
    final ahora = DateTime.now();
    final id = await almacen.siguienteIdLocal();
    final carpeta = CarpetaDto(
      id: id,
      nombre: datos['nombre'] as String? ?? '',
      icono: datos['icono'] as String?,
      color: datos['color'] as String?,
      padreId: (datos['padreId'] as num?)?.toInt(),
      createdAt: ahora,
      updatedAt: ahora,
    );
    await almacen.guardarCarpeta(usuarioId, carpeta);
    await cola.encolar(
      OperacionPendiente(
        usuarioId: usuarioId,
        entidad: TipoEntidadOffline.carpeta,
        tipo: TipoOperacionOffline.crear,
        entidadId: id,
        datos: Map<String, dynamic>.from(datos),
        creadaEn: ahora,
        clave: claveIdempotencia ?? OperacionPendiente.nuevaClave(),
      ),
    );
    return carpeta;
  }

  Future<CarpetaDto> actualizarCarpetaLocal(
    int usuarioId,
    int id,
    Map<String, dynamic> datos,
  ) async {
    final actual =
        await almacen.leerCarpeta(usuarioId, id) ??
        CarpetaDto(id: id, nombre: '');
    final ahora = DateTime.now();
    final actualizada = actual.copyWith(
      nombre: datos.containsKey('nombre')
          ? datos['nombre'] as String
          : actual.nombre,
      icono: datos.containsKey('icono') ? datos['icono'] : actual.icono,
      color: datos.containsKey('color') ? datos['color'] : actual.color,
      padreId: datos.containsKey('padreId')
          ? (datos['padreId'] as num?)?.toInt()
          : actual.padreId,
      updatedAt: ahora,
    );
    await almacen.guardarCarpeta(usuarioId, actualizada);
    await cola.encolar(
      OperacionPendiente(
        usuarioId: usuarioId,
        entidad: TipoEntidadOffline.carpeta,
        tipo: TipoOperacionOffline.actualizar,
        entidadId: id,
        datos: Map<String, dynamic>.from(datos),
        creadaEn: ahora,
        clave: OperacionPendiente.nuevaClave(),
      ),
    );
    return actualizada;
  }

  /// Elimina una carpeta en local y sube sus notas y subcarpetas al padre,
  /// replicando la regla del servidor.
  Future<void> eliminarCarpetaLocal(int usuarioId, int id) async {
    final carpeta = await almacen.leerCarpeta(usuarioId, id);
    final nuevoPadre = carpeta?.padreId;

    final carpetas = await almacen.leerCarpetas(usuarioId);
    for (final c in carpetas) {
      if (c.padreId == id) {
        await almacen.guardarCarpeta(
          usuarioId,
          c.copyWith(padreId: nuevoPadre),
        );
      }
    }
    final notas = await almacen.leerNotas(usuarioId);
    for (final n in notas) {
      if (n.carpetaId == id) {
        await almacen.guardarNota(usuarioId, n.copyWith(carpetaId: nuevoPadre));
      }
    }

    await almacen.eliminarCarpeta(usuarioId, id);
    await cola.encolar(
      OperacionPendiente(
        usuarioId: usuarioId,
        entidad: TipoEntidadOffline.carpeta,
        tipo: TipoOperacionOffline.eliminar,
        entidadId: id,
        datos: const <String, dynamic>{},
        creadaEn: DateTime.now(),
        clave: OperacionPendiente.nuevaClave(),
      ),
    );
  }
}
