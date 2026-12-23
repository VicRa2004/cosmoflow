import 'dart:convert';

/// Recursos que avisa `GET /api/eventos`.
enum RecursoEnVivo { tareas, notificaciones, notas, recordatorios }

/// Lee los eventos `cambio` de un stream SSE que llega en trozos arbitrarios.
class AnalizadorSse {
  final List<int> _linea = <int>[];
  String? _evento;
  String _datos = '';

  /// Devuelve los recursos de los eventos que [trozo] deja completos.
  Set<RecursoEnVivo> agregar(List<int> trozo) {
    final recursos = <RecursoEnVivo>{};
    for (final byte in trozo) {
      // El salto de línea nunca forma parte de un carácter multibyte, así que
      // cada línea se decodifica entera.
      if (byte != 0x0A) {
        _linea.add(byte);
        continue;
      }
      var linea = utf8.decode(_linea, allowMalformed: true);
      _linea.clear();
      if (linea.endsWith('\r')) linea = linea.substring(0, linea.length - 1);
      if (linea.isEmpty) {
        final recurso = _cerrarEvento();
        if (recurso != null) recursos.add(recurso);
      } else if (linea.startsWith('event:')) {
        _evento = linea.substring(6).trim();
      } else if (linea.startsWith('data:')) {
        _datos += linea.substring(5).trim();
      }
    }
    return recursos;
  }

  RecursoEnVivo? _cerrarEvento() {
    final evento = _evento;
    final datos = _datos;
    _evento = null;
    _datos = '';
    if (evento != 'cambio') return null;
    try {
      final json = jsonDecode(datos);
      if (json is! Map) return null;
      return RecursoEnVivo.values.asNameMap()[json['recurso']];
    } on FormatException {
      return null;
    }
  }
}
