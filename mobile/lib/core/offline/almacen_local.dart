import '../../modules/notas/models/carpeta_model.dart';
import '../../modules/notas/models/nota_model.dart';
import '../../modules/tags/models/tag_model.dart';
import '../../modules/tareas/models/tarea_model.dart';
import 'operacion_pendiente.dart';

/// Contrato de persistencia local para el modo sin conexión (notas, carpetas,
/// tareas personales, etiquetas y cola de mutaciones).
abstract class AlmacenLocal {
  Future<void> inicializar();

  /// Genera un ID local temporal negativo único (`-1, -2, -3...`).
  Future<int> siguienteIdLocal();

  Future<List<NotaDto>> leerNotas(int usuarioId);
  Future<NotaDto?> leerNota(int usuarioId, int id);
  Future<void> guardarNota(int usuarioId, NotaDto nota);
  Future<void> eliminarNota(int usuarioId, int id);
  Future<void> reemplazarNotasDesdeServidor(
    int usuarioId,
    List<NotaDto> servidor,
    Set<int> idsProtegidos,
  );

  Future<List<CarpetaDto>> leerCarpetas(int usuarioId);
  Future<CarpetaDto?> leerCarpeta(int usuarioId, int id);
  Future<void> guardarCarpeta(int usuarioId, CarpetaDto carpeta);
  Future<void> eliminarCarpeta(int usuarioId, int id);
  Future<void> reemplazarCarpetasDesdeServidor(
    int usuarioId,
    List<CarpetaDto> servidor,
    Set<int> idsProtegidos,
  );

  Future<List<TareaDto>> leerTareas(int usuarioId);
  Future<TareaDto?> leerTarea(int usuarioId, int id);
  Future<void> guardarTarea(int usuarioId, TareaDto tarea);
  Future<void> eliminarTarea(int usuarioId, int id);
  Future<void> reemplazarTareasDesdeServidor(
    int usuarioId,
    List<TareaDto> servidor,
    Set<int> idsProtegidos,
  );

  Future<List<TagDto>> leerTags(int usuarioId);
  Future<void> reemplazarTags(int usuarioId, List<TagDto> tags);

  Future<List<OperacionPendiente>> leerOperaciones(int usuarioId);
  Future<void> guardarOperaciones(
    int usuarioId,
    List<OperacionPendiente> operaciones,
  );

  /// Borra todo el estado local de un usuario (al cerrar sesión manualmente).
  Future<void> limpiarUsuario(int usuarioId);
}

/// Implementación en memoria para pruebas unitarias y de widgets.
class MemoriaAlmacenLocal implements AlmacenLocal {
  int _secuenciaLocal = 0;
  final Map<int, Map<int, NotaDto>> _notas = <int, Map<int, NotaDto>>{};
  final Map<int, Map<int, CarpetaDto>> _carpetas =
      <int, Map<int, CarpetaDto>>{};
  final Map<int, Map<int, TareaDto>> _tareas = <int, Map<int, TareaDto>>{};
  final Map<int, List<TagDto>> _tags = <int, List<TagDto>>{};
  final Map<int, List<OperacionPendiente>> _operaciones =
      <int, List<OperacionPendiente>>{};

  @override
  Future<void> inicializar() async {}

  @override
  Future<int> siguienteIdLocal() async => --_secuenciaLocal;

  Map<int, NotaDto> _notasDe(int usuarioId) =>
      _notas.putIfAbsent(usuarioId, () => <int, NotaDto>{});

  Map<int, CarpetaDto> _carpetasDe(int usuarioId) =>
      _carpetas.putIfAbsent(usuarioId, () => <int, CarpetaDto>{});

  Map<int, TareaDto> _tareasDe(int usuarioId) =>
      _tareas.putIfAbsent(usuarioId, () => <int, TareaDto>{});

  @override
  Future<List<NotaDto>> leerNotas(int usuarioId) async =>
      _notasDe(usuarioId).values.toList(growable: false);

  @override
  Future<NotaDto?> leerNota(int usuarioId, int id) async =>
      _notasDe(usuarioId)[id];

  @override
  Future<void> guardarNota(int usuarioId, NotaDto nota) async {
    _notasDe(usuarioId)[nota.id] = nota;
  }

  @override
  Future<void> eliminarNota(int usuarioId, int id) async {
    _notasDe(usuarioId).remove(id);
  }

  @override
  Future<void> reemplazarNotasDesdeServidor(
    int usuarioId,
    List<NotaDto> servidor,
    Set<int> idsProtegidos,
  ) async {
    final actuales = _notasDe(usuarioId);
    final siguiente = <int, NotaDto>{
      for (final n in servidor)
        if (!idsProtegidos.contains(n.id)) n.id: n,
    };
    for (final id in idsProtegidos) {
      final previa = actuales[id];
      if (previa != null) siguiente[id] = previa;
    }
    _notas[usuarioId] = siguiente;
  }

  @override
  Future<List<CarpetaDto>> leerCarpetas(int usuarioId) async =>
      _carpetasDe(usuarioId).values.toList(growable: false);

  @override
  Future<CarpetaDto?> leerCarpeta(int usuarioId, int id) async =>
      _carpetasDe(usuarioId)[id];

  @override
  Future<void> guardarCarpeta(int usuarioId, CarpetaDto carpeta) async {
    _carpetasDe(usuarioId)[carpeta.id] = carpeta;
  }

  @override
  Future<void> eliminarCarpeta(int usuarioId, int id) async {
    _carpetasDe(usuarioId).remove(id);
  }

  @override
  Future<void> reemplazarCarpetasDesdeServidor(
    int usuarioId,
    List<CarpetaDto> servidor,
    Set<int> idsProtegidos,
  ) async {
    final actuales = _carpetasDe(usuarioId);
    final siguiente = <int, CarpetaDto>{
      for (final c in servidor)
        if (!idsProtegidos.contains(c.id)) c.id: c,
    };
    for (final id in idsProtegidos) {
      final previa = actuales[id];
      if (previa != null) siguiente[id] = previa;
    }
    _carpetas[usuarioId] = siguiente;
  }

  @override
  Future<List<TareaDto>> leerTareas(int usuarioId) async =>
      _tareasDe(usuarioId).values.toList(growable: false);

  @override
  Future<TareaDto?> leerTarea(int usuarioId, int id) async =>
      _tareasDe(usuarioId)[id];

  @override
  Future<void> guardarTarea(int usuarioId, TareaDto tarea) async {
    _tareasDe(usuarioId)[tarea.id] = tarea;
  }

  @override
  Future<void> eliminarTarea(int usuarioId, int id) async {
    _tareasDe(usuarioId).remove(id);
  }

  @override
  Future<void> reemplazarTareasDesdeServidor(
    int usuarioId,
    List<TareaDto> servidor,
    Set<int> idsProtegidos,
  ) async {
    final actuales = _tareasDe(usuarioId);
    final siguiente = <int, TareaDto>{
      for (final t in servidor)
        if (!idsProtegidos.contains(t.id)) t.id: t,
    };
    for (final id in idsProtegidos) {
      final previa = actuales[id];
      if (previa != null) siguiente[id] = previa;
    }
    _tareas[usuarioId] = siguiente;
  }

  @override
  Future<List<TagDto>> leerTags(int usuarioId) async =>
      _tags[usuarioId] ?? const <TagDto>[];

  @override
  Future<void> reemplazarTags(int usuarioId, List<TagDto> tags) async {
    _tags[usuarioId] = List<TagDto>.from(tags, growable: false);
  }

  @override
  Future<List<OperacionPendiente>> leerOperaciones(int usuarioId) async =>
      List<OperacionPendiente>.from(
        _operaciones[usuarioId] ?? const <OperacionPendiente>[],
        growable: false,
      );

  @override
  Future<void> guardarOperaciones(
    int usuarioId,
    List<OperacionPendiente> operaciones,
  ) async {
    _operaciones[usuarioId] = List<OperacionPendiente>.from(
      operaciones,
      growable: false,
    );
  }

  @override
  Future<void> limpiarUsuario(int usuarioId) async {
    _notas.remove(usuarioId);
    _carpetas.remove(usuarioId);
    _tareas.remove(usuarioId);
    _tags.remove(usuarioId);
    _operaciones.remove(usuarioId);
  }
}
