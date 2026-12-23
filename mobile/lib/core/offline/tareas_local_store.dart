import '../../modules/tareas/models/tarea_model.dart';
import 'almacen_local.dart';
import 'cola_sin_conexion.dart';
import 'operacion_pendiente.dart';

/// Lectura, filtrado, ordenación RN-43 y mutaciones locales para tareas personales.
class TareasLocalStore {
  const TareasLocalStore({required this.almacen, required this.cola});

  final AlmacenLocal almacen;
  final ColaSinConexion cola;

  static int _pesoPrioridad(PrioridadTarea p) => switch (p) {
    PrioridadTarea.alta => 3,
    PrioridadTarea.media => 2,
    PrioridadTarea.baja => 1,
  };

  /// Orden RN-43: fijadas primero, luego vencimiento más próximo (sin fecha al
  /// final), prioridad descendente y por último id ascendente.
  static void ordenarRn43(List<TareaDto> lista) {
    lista.sort((a, b) {
      if (a.isFijada != b.isFijada) return a.isFijada ? -1 : 1;
      final va = a.fechaVencimiento;
      final vb = b.fechaVencimiento;
      if (va != vb) {
        if (va == null || va.isEmpty) return 1;
        if (vb == null || vb.isEmpty) return -1;
        final cmp = va.compareTo(vb);
        if (cmp != 0) return cmp;
      }
      final pa = _pesoPrioridad(a.prioridad);
      final pb = _pesoPrioridad(b.prioridad);
      if (pa != pb) return pb.compareTo(pa);
      return a.id.compareTo(b.id);
    });
  }

  static void ordenar(List<TareaDto> lista, OrdenTareas? orden) {
    if (orden == null || orden == OrdenTareas.vencimiento) {
      ordenarRn43(lista);
      return;
    }
    lista.sort((a, b) {
      if (a.isFijada != b.isFijada) return a.isFijada ? -1 : 1;
      switch (orden) {
        case OrdenTareas.vencimientoDesc:
          final va = a.fechaVencimiento;
          final vb = b.fechaVencimiento;
          if (va != vb) {
            if (va == null || va.isEmpty) return 1;
            if (vb == null || vb.isEmpty) return -1;
            final cmp = vb.compareTo(va);
            if (cmp != 0) return cmp;
          }
          final pa = _pesoPrioridad(a.prioridad);
          final pb = _pesoPrioridad(b.prioridad);
          if (pa != pb) return pb.compareTo(pa);
          return b.id.compareTo(a.id);
        case OrdenTareas.recientes:
          return b.id.compareTo(a.id);
        case OrdenTareas.antiguas:
          return a.id.compareTo(b.id);
        case OrdenTareas.vencimiento:
          return 0;
      }
    });
  }

  Future<PaginaTareas> listarTareas(
    int usuarioId, {
    int pagina = 1,
    int limite = 25,
    String? busqueda,
    EstadoTarea? estado,
    bool? fijada,
    int? tagId,
    OrdenTareas? orden,
  }) async {
    final todas = await almacen.leerTareas(usuarioId);
    final q = busqueda?.trim().toLowerCase() ?? '';
    final filtradas = todas.where((t) {
      if (t.isCompartida) return false;
      if (estado != null && t.estado != estado) return false;
      if (fijada == true && !t.isFijada) return false;
      if (tagId != null && !t.tagIds.contains(tagId)) return false;
      if (q.isNotEmpty) {
        final enTitulo = t.titulo.toLowerCase().contains(q);
        final enContenido = t.contenido.toLowerCase().contains(q);
        if (!enTitulo && !enContenido) return false;
      }
      return true;
    }).toList();

    ordenar(filtradas, orden);
    final total = filtradas.length;
    final inicio = ((pagina - 1) * limite).clamp(0, total);
    final fin = (inicio + limite).clamp(0, total);
    final totalPaginas = total == 0 ? 1 : ((total + limite - 1) ~/ limite);

    return PaginaTareas(
      datos: filtradas.sublist(inicio, fin),
      pagina: pagina,
      totalPaginas: totalPaginas,
      totalElementos: total,
    );
  }

  Future<PaginaTareas> listarPendientes(
    int usuarioId, {
    int pagina = 1,
    int limite = 25,
    bool sinRevision = false,
    String? venceDesde,
    String? venceHasta,
    bool sinFecha = false,
    String? tipo,
    int? organizacionId,
    int? equipoId,
    int? proyectoId,
    PrioridadTarea? prioridad,
    EstadoTarea? estado,
    int? tagId,
  }) async {
    final todas = await almacen.leerTareas(usuarioId);
    final filtradas = todas.where((t) {
      if (t.isCompartida) return false;
      if (!t.estado.isAbierta) return false;
      if (sinRevision && t.estado == EstadoTarea.enRevision) return false;
      if (tipo != null && tipo != 'personal') return false;
      if (organizacionId != null || equipoId != null || proyectoId != null) {
        return false;
      }
      if (estado != null && t.estado != estado) return false;
      if (prioridad != null && t.prioridad != prioridad) return false;
      if (tagId != null && !t.tagIds.contains(tagId)) return false;
      if (sinFecha) {
        if (t.fechaVencimiento != null && t.fechaVencimiento!.isNotEmpty) {
          return false;
        }
      } else if (venceDesde != null || venceHasta != null) {
        final dia = t.fechaVencimiento;
        if (dia == null || dia.isEmpty) return false;
        if (venceDesde != null && dia.compareTo(venceDesde) < 0) return false;
        if (venceHasta != null && dia.compareTo(venceHasta) > 0) return false;
      }
      return true;
    }).toList();

    ordenarRn43(filtradas);
    final total = filtradas.length;
    final inicio = ((pagina - 1) * limite).clamp(0, total);
    final fin = (inicio + limite).clamp(0, total);
    final totalPaginas = total == 0 ? 1 : ((total + limite - 1) ~/ limite);

    return PaginaTareas(
      datos: filtradas.sublist(inicio, fin),
      pagina: pagina,
      totalPaginas: totalPaginas,
      totalElementos: total,
    );
  }

  Future<List<TareaDto>> listarCalendario(
    int usuarioId,
    String desde,
    String hasta,
  ) async {
    final todas = await almacen.leerTareas(usuarioId);
    final filtradas = todas.where((t) {
      if (t.isCompartida || !t.estado.isAbierta) return false;
      final dia = t.fechaVencimiento ?? t.fechaInicio;
      if (dia == null || dia.isEmpty) return false;
      return dia.compareTo(desde) >= 0 && dia.compareTo(hasta) <= 0;
    }).toList();
    ordenarRn43(filtradas);
    return filtradas;
  }

  Future<TareaDto?> obtenerTarea(int usuarioId, int id) =>
      almacen.leerTarea(usuarioId, id);

  Future<TareaDto> crearTareaLocal(
    int usuarioId,
    Map<String, dynamic> datos, {
    String? claveIdempotencia,
  }) async {
    final ahora = DateTime.now();
    final id = await almacen.siguienteIdLocal();
    final tarea = _tareaDesdePayload(id, datos);
    await almacen.guardarTarea(usuarioId, tarea);
    await cola.encolar(
      OperacionPendiente(
        usuarioId: usuarioId,
        entidad: TipoEntidadOffline.tarea,
        tipo: TipoOperacionOffline.crear,
        entidadId: id,
        datos: Map<String, dynamic>.from(datos),
        creadaEn: ahora,
        clave: claveIdempotencia ?? OperacionPendiente.nuevaClave(),
      ),
    );
    return tarea;
  }

  Future<TareaDto> actualizarTareaLocal(
    int usuarioId,
    int id,
    Map<String, dynamic> datos,
  ) async {
    final actual =
        await almacen.leerTarea(usuarioId, id) ??
        TareaDto(
          id: id,
          titulo: '',
          contenido: '',
          estado: EstadoTarea.pendiente,
          prioridad: PrioridadTarea.media,
        );
    final actualizada = _aplicarCambios(actual, datos);
    await almacen.guardarTarea(usuarioId, actualizada);
    await cola.encolar(
      OperacionPendiente(
        usuarioId: usuarioId,
        entidad: TipoEntidadOffline.tarea,
        tipo: TipoOperacionOffline.actualizar,
        entidadId: id,
        datos: Map<String, dynamic>.from(datos),
        creadaEn: DateTime.now(),
        clave: OperacionPendiente.nuevaClave(),
      ),
    );
    return actualizada;
  }

  Future<TareaDto> duplicarTareaLocal(int usuarioId, int id) async {
    final orig = await almacen.leerTarea(usuarioId, id);
    if (orig == null) {
      throw StateError('Tarea #$id no encontrada en caché local');
    }
    return crearTareaLocal(usuarioId, <String, dynamic>{
      'titulo': '${orig.titulo} (copia)',
      'contenido': orig.contenido,
      'estado': EstadoTarea.pendiente.valorApi,
      'prioridad': orig.prioridad.valorApi,
      'fechaInicio': orig.fechaInicio,
      'fechaVencimiento': orig.fechaVencimiento,
      'color': orig.color,
      'isFijada': false,
      'dependeDeId': orig.dependeDeId,
      'recurrencia': orig.recurrencia?.valorApi,
      'tagIds': orig.tagIds,
      'subtareas': orig.subtareas
          .map(
            (s) => <String, dynamic>{'titulo': s.titulo, 'completada': false},
          )
          .toList(growable: false),
    });
  }

  Future<void> eliminarTareaLocal(int usuarioId, int id) async {
    await almacen.eliminarTarea(usuarioId, id);
    await cola.encolar(
      OperacionPendiente(
        usuarioId: usuarioId,
        entidad: TipoEntidadOffline.tarea,
        tipo: TipoOperacionOffline.eliminar,
        entidadId: id,
        datos: const <String, dynamic>{},
        creadaEn: DateTime.now(),
        clave: OperacionPendiente.nuevaClave(),
      ),
    );
  }

  TareaDto _tareaDesdePayload(int id, Map<String, dynamic> d) {
    final base = TareaDto(
      id: id,
      titulo: d['titulo'] as String? ?? '',
      contenido: d['contenido'] as String? ?? '',
      estado: EstadoTarea.fromValorApi(d['estado'] as String?),
      prioridad: PrioridadTarea.fromValorApi(d['prioridad'] as String?),
    );
    return _aplicarCambios(base, d);
  }

  TareaDto _aplicarCambios(TareaDto actual, Map<String, dynamic> d) {
    final tagIdsRaw = d['tagIds'];
    final subtareasRaw = d['subtareas'];
    return actual.copyWith(
      titulo: d.containsKey('titulo') ? d['titulo'] as String : actual.titulo,
      contenido: d.containsKey('contenido')
          ? d['contenido'] as String
          : actual.contenido,
      estado: d.containsKey('estado')
          ? EstadoTarea.fromValorApi(d['estado'] as String?)
          : actual.estado,
      prioridad: d.containsKey('prioridad')
          ? PrioridadTarea.fromValorApi(d['prioridad'] as String?)
          : actual.prioridad,
      fechaInicio: d.containsKey('fechaInicio')
          ? d['fechaInicio'] as String?
          : actual.fechaInicio,
      fechaVencimiento: d.containsKey('fechaVencimiento')
          ? d['fechaVencimiento'] as String?
          : actual.fechaVencimiento,
      color: d.containsKey('color') ? d['color'] as String? : actual.color,
      isFijada: d.containsKey('isFijada')
          ? (d['isFijada'] as bool? ?? actual.isFijada)
          : actual.isFijada,
      dependeDeId: d.containsKey('dependeDeId')
          ? (d['dependeDeId'] as num?)?.toInt()
          : actual.dependeDeId,
      recurrencia: d.containsKey('recurrencia')
          ? RecurrenciaTarea.fromValorApi(d['recurrencia'] as String?)
          : actual.recurrencia,
      tagIds: d.containsKey('tagIds') && tagIdsRaw is List
          ? tagIdsRaw.whereType<num>().map((e) => e.toInt()).toList()
          : actual.tagIds,
      subtareas: d.containsKey('subtareas') && subtareasRaw is List
          ? subtareasRaw
                .whereType<Map<String, dynamic>>()
                .map(SubtareaDto.fromJson)
                .toList(growable: false)
          : actual.subtareas,
    );
  }
}
