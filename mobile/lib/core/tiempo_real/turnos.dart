/// Orden de las peticiones de una pantalla: una respuesta (o un error) vieja
/// nunca pisa a una más reciente.
class Turnos {
  int _ultimo = 0;
  int _minimo = 0;

  /// Número de una petición nueva. Una carga visible (no [silenciosa])
  /// descarta ya las que sigan en vuelo; una silenciosa solo las descarta al
  /// llegar, por si falla y la anterior sigue sirviendo.
  int pedir({bool silenciosa = false}) {
    final turno = ++_ultimo;
    if (!silenciosa) _minimo = turno;
    return turno;
  }

  /// `true` si no ha llegado ni se ha pedido nada que la deje vieja.
  bool aceptar(int turno) {
    if (turno < _minimo) return false;
    _minimo = turno;
    return true;
  }

  /// La pantalla cambió por su cuenta: lo que sigue en vuelo ya no vale.
  void descartar() => _minimo = ++_ultimo;
}
