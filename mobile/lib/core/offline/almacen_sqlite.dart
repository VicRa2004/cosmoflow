import 'dart:convert';

import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import '../../modules/notas/models/carpeta_model.dart';
import '../../modules/notas/models/nota_model.dart';
import '../../modules/tags/models/tag_model.dart';
import '../../modules/tareas/models/tarea_model.dart';
import 'almacen_local.dart';
import 'operacion_pendiente.dart';

/// Persistencia local en SQLite para el modo sin conexión.
class SqfliteAlmacenLocal implements AlmacenLocal {
  SqfliteAlmacenLocal({this.rutaDb});

  final String? rutaDb;
  Database? _db;

  Future<Database> _obtenerDb() async {
    if (_db != null) return _db!;
    await inicializar();
    return _db!;
  }

  @override
  Future<void> inicializar() async {
    if (_db != null) return;
    final ruta =
        rutaDb ?? p.join(await getDatabasesPath(), 'cosmoflow_offline.db');
    _db = await openDatabase(
      ruta,
      version: 1,
      onCreate: (db, _) async {
        await db.execute('''
          CREATE TABLE notas (
            usuario_id INTEGER NOT NULL,
            id INTEGER NOT NULL,
            json TEXT NOT NULL,
            PRIMARY KEY (usuario_id, id)
          )
        ''');
        await db.execute('''
          CREATE TABLE carpetas (
            usuario_id INTEGER NOT NULL,
            id INTEGER NOT NULL,
            json TEXT NOT NULL,
            PRIMARY KEY (usuario_id, id)
          )
        ''');
        await db.execute('''
          CREATE TABLE tareas (
            usuario_id INTEGER NOT NULL,
            id INTEGER NOT NULL,
            json TEXT NOT NULL,
            PRIMARY KEY (usuario_id, id)
          )
        ''');
        await db.execute('''
          CREATE TABLE tags (
            usuario_id INTEGER NOT NULL,
            id INTEGER NOT NULL,
            json TEXT NOT NULL,
            PRIMARY KEY (usuario_id, id)
          )
        ''');
        await db.execute('''
          CREATE TABLE operaciones (
            usuario_id INTEGER NOT NULL,
            orden INTEGER NOT NULL,
            json TEXT NOT NULL,
            PRIMARY KEY (usuario_id, orden)
          )
        ''');
        await db.execute('''
          CREATE TABLE meta (
            clave TEXT PRIMARY KEY,
            valor TEXT NOT NULL
          )
        ''');
      },
    );
  }

  @override
  Future<int> siguienteIdLocal() async {
    final db = await _obtenerDb();
    return db.transaction<int>((txn) async {
      final filas = await txn.query(
        'meta',
        where: 'clave = ?',
        whereArgs: const <Object>['seq_local'],
      );
      final actual = filas.isEmpty
          ? 0
          : int.tryParse(filas.first['valor'] as String) ?? 0;
      final siguiente = actual - 1;
      await txn.insert('meta', <String, Object?>{
        'clave': 'seq_local',
        'valor': siguiente.toString(),
      }, conflictAlgorithm: ConflictAlgorithm.replace);
      return siguiente;
    });
  }

  Future<List<T>> _leerTabla<T>(
    String tabla,
    int usuarioId,
    T Function(Map<String, dynamic>) fromJson,
  ) async {
    final db = await _obtenerDb();
    final filas = await db.query(
      tabla,
      where: 'usuario_id = ?',
      whereArgs: <Object>[usuarioId],
    );
    return filas
        .map(
          (f) =>
              fromJson(jsonDecode(f['json'] as String) as Map<String, dynamic>),
        )
        .toList(growable: false);
  }

  Future<T?> _leerPorId<T>(
    String tabla,
    int usuarioId,
    int id,
    T Function(Map<String, dynamic>) fromJson,
  ) async {
    final db = await _obtenerDb();
    final filas = await db.query(
      tabla,
      where: 'usuario_id = ? AND id = ?',
      whereArgs: <Object>[usuarioId, id],
      limit: 1,
    );
    if (filas.isEmpty) return null;
    return fromJson(
      jsonDecode(filas.first['json'] as String) as Map<String, dynamic>,
    );
  }

  Future<void> _guardarFila(
    String tabla,
    int usuarioId,
    int id,
    Map<String, dynamic> json,
  ) async {
    final db = await _obtenerDb();
    await db.insert(tabla, <String, Object?>{
      'usuario_id': usuarioId,
      'id': id,
      'json': jsonEncode(json),
    }, conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<void> _eliminarFila(String tabla, int usuarioId, int id) async {
    final db = await _obtenerDb();
    await db.delete(
      tabla,
      where: 'usuario_id = ? AND id = ?',
      whereArgs: <Object>[usuarioId, id],
    );
  }

  Future<void> _reemplazarTablaProtegida<T>(
    String tabla,
    int usuarioId,
    List<T> servidor,
    Set<int> idsProtegidos,
    int Function(T) getId,
    Map<String, dynamic> Function(T) toJson,
  ) async {
    final db = await _obtenerDb();
    await db.transaction((txn) async {
      if (idsProtegidos.isEmpty) {
        await txn.delete(
          tabla,
          where: 'usuario_id = ?',
          whereArgs: <Object>[usuarioId],
        );
      } else {
        final placeholders = List<String>.filled(
          idsProtegidos.length,
          '?',
        ).join(', ');
        await txn.delete(
          tabla,
          where: 'usuario_id = ? AND id NOT IN ($placeholders)',
          whereArgs: <Object>[usuarioId, ...idsProtegidos],
        );
      }
      final batch = txn.batch();
      for (final item in servidor) {
        final id = getId(item);
        if (idsProtegidos.contains(id)) continue;
        batch.insert(tabla, <String, Object?>{
          'usuario_id': usuarioId,
          'id': id,
          'json': jsonEncode(toJson(item)),
        }, conflictAlgorithm: ConflictAlgorithm.replace);
      }
      await batch.commit(noResult: true);
    });
  }

  @override
  Future<List<NotaDto>> leerNotas(int usuarioId) =>
      _leerTabla('notas', usuarioId, NotaDto.fromJson);

  @override
  Future<NotaDto?> leerNota(int usuarioId, int id) =>
      _leerPorId('notas', usuarioId, id, NotaDto.fromJson);

  @override
  Future<void> guardarNota(int usuarioId, NotaDto nota) =>
      _guardarFila('notas', usuarioId, nota.id, nota.toJson());

  @override
  Future<void> eliminarNota(int usuarioId, int id) =>
      _eliminarFila('notas', usuarioId, id);

  @override
  Future<void> reemplazarNotasDesdeServidor(
    int usuarioId,
    List<NotaDto> servidor,
    Set<int> idsProtegidos,
  ) => _reemplazarTablaProtegida(
    'notas',
    usuarioId,
    servidor,
    idsProtegidos,
    (n) => n.id,
    (n) => n.toJson(),
  );

  @override
  Future<List<CarpetaDto>> leerCarpetas(int usuarioId) =>
      _leerTabla('carpetas', usuarioId, CarpetaDto.fromJson);

  @override
  Future<CarpetaDto?> leerCarpeta(int usuarioId, int id) =>
      _leerPorId('carpetas', usuarioId, id, CarpetaDto.fromJson);

  @override
  Future<void> guardarCarpeta(int usuarioId, CarpetaDto carpeta) =>
      _guardarFila('carpetas', usuarioId, carpeta.id, carpeta.toJson());

  @override
  Future<void> eliminarCarpeta(int usuarioId, int id) =>
      _eliminarFila('carpetas', usuarioId, id);

  @override
  Future<void> reemplazarCarpetasDesdeServidor(
    int usuarioId,
    List<CarpetaDto> servidor,
    Set<int> idsProtegidos,
  ) => _reemplazarTablaProtegida(
    'carpetas',
    usuarioId,
    servidor,
    idsProtegidos,
    (c) => c.id,
    (c) => c.toJson(),
  );

  @override
  Future<List<TareaDto>> leerTareas(int usuarioId) =>
      _leerTabla('tareas', usuarioId, TareaDto.fromJson);

  @override
  Future<TareaDto?> leerTarea(int usuarioId, int id) =>
      _leerPorId('tareas', usuarioId, id, TareaDto.fromJson);

  @override
  Future<void> guardarTarea(int usuarioId, TareaDto tarea) =>
      _guardarFila('tareas', usuarioId, tarea.id, tarea.toJson());

  @override
  Future<void> eliminarTarea(int usuarioId, int id) =>
      _eliminarFila('tareas', usuarioId, id);

  @override
  Future<void> reemplazarTareasDesdeServidor(
    int usuarioId,
    List<TareaDto> servidor,
    Set<int> idsProtegidos,
  ) => _reemplazarTablaProtegida(
    'tareas',
    usuarioId,
    servidor,
    idsProtegidos,
    (t) => t.id,
    (t) => t.toJson(),
  );

  @override
  Future<List<TagDto>> leerTags(int usuarioId) =>
      _leerTabla('tags', usuarioId, TagDto.fromJson);

  @override
  Future<void> reemplazarTags(int usuarioId, List<TagDto> tags) =>
      _reemplazarTablaProtegida(
        'tags',
        usuarioId,
        tags,
        const <int>{},
        (t) => t.id,
        (t) => t.toJson(),
      );

  @override
  Future<List<OperacionPendiente>> leerOperaciones(int usuarioId) async {
    final db = await _obtenerDb();
    final filas = await db.query(
      'operaciones',
      where: 'usuario_id = ?',
      whereArgs: <Object>[usuarioId],
      orderBy: 'orden ASC',
    );
    return filas
        .map(
          (f) => OperacionPendiente.fromJson(
            jsonDecode(f['json'] as String) as Map<String, dynamic>,
          ),
        )
        .toList(growable: false);
  }

  @override
  Future<void> guardarOperaciones(
    int usuarioId,
    List<OperacionPendiente> operaciones,
  ) async {
    final db = await _obtenerDb();
    await db.transaction((txn) async {
      await txn.delete(
        'operaciones',
        where: 'usuario_id = ?',
        whereArgs: <Object>[usuarioId],
      );
      final batch = txn.batch();
      for (var i = 0; i < operaciones.length; i++) {
        batch.insert('operaciones', <String, Object?>{
          'usuario_id': usuarioId,
          'orden': i,
          'json': jsonEncode(operaciones[i].toJson()),
        });
      }
      await batch.commit(noResult: true);
    });
  }

  @override
  Future<void> limpiarUsuario(int usuarioId) async {
    final db = await _obtenerDb();
    await db.transaction((txn) async {
      for (final tabla in const <String>[
        'notas',
        'carpetas',
        'tareas',
        'tags',
        'operaciones',
      ]) {
        await txn.delete(
          tabla,
          where: 'usuario_id = ?',
          whereArgs: <Object>[usuarioId],
        );
      }
    });
  }
}
