import '../../tareas/widgets/calendario_tareas.dart' show diaLocal;

int _entero(Object? v) => (v as num?)?.toInt() ?? 0;
double? _horas(Object? v) => (v as num?)?.toDouble();
Map<String, dynamic> _mapa(Object? v) =>
    v is Map<String, dynamic> ? v : const <String, dynamic>{};
List<T> _lista<T>(Object? v, T Function(Map<String, dynamic>) leer) => v is List
    ? v.whereType<Map<String, dynamic>>().map(leer).toList(growable: false)
    : <T>[];

/// Completadas de un proyecto (`null` = sin proyecto) y su ciclo promedio.
typedef EntregasProyecto = ({int? proyectoId, int completadas, double? ciclo});
typedef EntregasOrganizacion = ({int? organizacionId, int completadas});
typedef MetricasPersona = ({
  int usuarioId,
  int completadas,
  int abiertas,
  double? ciclo,
});

/// Respuesta de `GET /api/tareas/metricas`.
class MetricasTareasDto {
  const MetricasTareasDto({
    required this.porSemana,
    required this.porProyecto,
    required this.porOrganizacion,
    required this.personas,
    required this.cicloHoras,
    required this.revisionHoras,
    required this.aTiempo,
    required this.conVencimiento,
    required this.abiertas,
    required this.vencidas,
    required this.bloqueadas,
    required this.sinResponsable,
    required this.estancadas,
    required this.actividad,
  });

  /// Lunes de la semana (AAAA-MM-DD) → completadas; solo las que tienen datos.
  final Map<String, int> porSemana;
  final List<EntregasProyecto> porProyecto;
  final List<EntregasOrganizacion> porOrganizacion;
  final List<MetricasPersona> personas;
  final double? cicloHoras;
  final double? revisionHoras;

  /// Proporción (0–1) entregada antes de su vencimiento.
  final double? aTiempo;
  final int conVencimiento;
  final int abiertas;
  final int vencidas;
  final int bloqueadas;
  final int sinResponsable;
  final int estancadas;

  /// Día (AAAA-MM-DD) → completadas; solo los que tienen datos.
  final Map<String, int> actividad;

  int get completadas =>
      porOrganizacion.fold(0, (suma, o) => suma + o.completadas);

  factory MetricasTareasDto.fromJson(Map<String, dynamic> json) {
    final entregas = _mapa(json['entregas']);
    final tiempos = _mapa(json['tiempos']);
    final salud = _mapa(json['salud']);
    Map<String, int> cuentas(Object? v, String clave) => <String, int>{
      for (final e in _lista(v, (m) => m))
        e[clave] as String: _entero(e['completadas']),
    };
    return MetricasTareasDto(
      porSemana: cuentas(entregas['porSemana'], 'semana'),
      porProyecto: _lista(
        entregas['porProyecto'],
        (m) => (
          proyectoId: (m['proyectoId'] as num?)?.toInt(),
          completadas: _entero(m['completadas']),
          ciclo: _horas(m['cicloHoras']),
        ),
      ),
      porOrganizacion: _lista(
        entregas['porOrganizacion'],
        (m) => (
          organizacionId: (m['organizacionId'] as num?)?.toInt(),
          completadas: _entero(m['completadas']),
        ),
      ),
      personas: _lista(
        json['personas'],
        (m) => (
          usuarioId: _entero(m['usuarioId']),
          completadas: _entero(m['completadas']),
          abiertas: _entero(m['abiertas']),
          ciclo: _horas(m['cicloHoras']),
        ),
      ),
      cicloHoras: _horas(tiempos['cicloHoras']),
      revisionHoras: _horas(tiempos['revisionHoras']),
      aTiempo: _horas(tiempos['aTiempo']),
      conVencimiento: _entero(tiempos['conVencimiento']),
      abiertas: _entero(salud['abiertas']),
      vencidas: _entero(salud['vencidas']),
      bloqueadas: _entero(salud['bloqueadas']),
      sinResponsable: _entero(salud['sinResponsable']),
      estancadas: _entero(salud['estancadas']),
      actividad: cuentas(json['actividad'], 'dia'),
    );
  }
}

/// Días del periodo, ambos incluidos (AAAA-MM-DD).
typedef RangoDias = ({String desde, String hasta});

/// Las últimas [semanas] hasta [hoy], como en la web.
RangoDias periodo(int semanas, DateTime hoy) => (
  desde: diaLocal(DateTime(hoy.year, hoy.month, hoy.day - (semanas * 7 - 1))),
  hasta: diaLocal(hoy),
);

/// Lunes de cada semana del periodo.
List<String> semanasDe(RangoDias rango) {
  final desde = DateTime.parse(rango.desde);
  final semanas = <String>[];
  var lunes = DateTime(desde.year, desde.month, desde.day - desde.weekday + 1);
  while (diaLocal(lunes).compareTo(rango.hasta) <= 0) {
    semanas.add(diaLocal(lunes));
    lunes = DateTime(lunes.year, lunes.month, lunes.day + 7);
  }
  return semanas;
}

/// «5 h» o, desde 2 días, «3,5 d»; `null` = «—».
String formatearHoras(double? horas) {
  if (horas == null) return '—';
  if (horas < 48) return '${horas.round()} h';
  final dias = (horas / 24).toStringAsFixed(1).replaceFirst('.0', '');
  return '${dias.replaceFirst('.', ',')} d';
}
