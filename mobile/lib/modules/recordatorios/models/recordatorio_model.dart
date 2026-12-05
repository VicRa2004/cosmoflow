/// Estado de un recordatorio (`RecordatorioDto.estado`).
enum EstadoRecordatorio {
  activo('activo', 'Activo'),
  pausado('pausado', 'Pausado'),
  terminado('terminado', 'Terminado');

  const EstadoRecordatorio(this.valorApi, this.etiqueta);
  final String valorApi;
  final String etiqueta;

  static EstadoRecordatorio desdeApi(String? v) => values.firstWhere(
    (e) => e.valorApi == v,
    orElse: () => EstadoRecordatorio.activo,
  );
}

/// Repetición (`RecordatorioDto.tipoRepeticion`).
enum TipoRepeticion {
  unaVez('una_vez', 'Una sola vez'),
  diaria('diaria', 'Diaria'),
  semanal('semanal', 'Semanal'),
  mensual('mensual', 'Mensual'),
  anual('anual', 'Anual');

  const TipoRepeticion(this.valorApi, this.etiqueta);
  final String valorApi;
  final String etiqueta;

  static TipoRepeticion desdeApi(String? v) => values.firstWhere(
    (e) => e.valorApi == v,
    orElse: () => TipoRepeticion.unaVez,
  );
}

const Map<int, String> diasSemanaCorto = <int, String>{
  1: 'Lun',
  2: 'Mar',
  3: 'Mié',
  4: 'Jue',
  5: 'Vie',
  6: 'Sáb',
  7: 'Dom',
};

/// DTO de recordatorio (`RecordatorioDto` en `schema.gen.ts`).
class RecordatorioDto {
  const RecordatorioDto({
    required this.id,
    required this.titulo,
    this.descripcion = '',
    this.organizacionId,
    this.organizacionNombre,
    this.estado = EstadoRecordatorio.activo,
    this.paraTodos = false,
    this.destinatarioIds = const <int>[],
    this.destinatarios = const <String>[],
    this.zonaHoraria = '',
    required this.fechaInicio,
    required this.horaLocal,
    this.tipoRepeticion = TipoRepeticion.unaVez,
    this.intervalo = 1,
    this.diasSemana = const <int>[],
    this.fechaFin,
    this.maxRepeticiones,
    this.proximaOcurrencia,
    this.puedeEditar = false,
  });

  final int id;
  final String titulo;
  final String descripcion;
  final int? organizacionId;
  final String? organizacionNombre;
  final EstadoRecordatorio estado;
  final bool paraTodos;
  final List<int> destinatarioIds;

  /// Nombres de los destinatarios.
  final List<String> destinatarios;
  final String zonaHoraria;

  /// `AAAA-MM-DD` y `HH:mm` en [zonaHoraria].
  final String fechaInicio;
  final String horaLocal;
  final TipoRepeticion tipoRepeticion;
  final int intervalo;
  final List<int> diasSemana;
  final String? fechaFin;
  final int? maxRepeticiones;
  final DateTime? proximaOcurrencia;
  final bool puedeEditar;

  factory RecordatorioDto.fromJson(Map<String, dynamic> json) {
    List<int> enteros(Object? v) => v is List
        ? v.whereType<num>().map((n) => n.toInt()).toList(growable: false)
        : const <int>[];
    return RecordatorioDto(
      id: (json['id'] as num).toInt(),
      titulo: json['titulo'] as String? ?? '',
      descripcion: json['descripcion'] as String? ?? '',
      organizacionId: (json['organizacionId'] as num?)?.toInt(),
      organizacionNombre: json['organizacionNombre'] as String?,
      estado: EstadoRecordatorio.desdeApi(json['estado'] as String?),
      paraTodos: json['paraTodos'] as bool? ?? false,
      destinatarioIds: enteros(json['destinatarioIds']),
      destinatarios: (json['destinatarios'] as List? ?? const <dynamic>[])
          .whereType<Map<String, dynamic>>()
          .map((d) => d['nombre'] as String? ?? '')
          .toList(growable: false),
      zonaHoraria: json['zonaHoraria'] as String? ?? '',
      fechaInicio: json['fechaInicio'] as String? ?? '',
      horaLocal: json['horaLocal'] as String? ?? '',
      tipoRepeticion: TipoRepeticion.desdeApi(
        json['tipoRepeticion'] as String?,
      ),
      intervalo: (json['intervalo'] as num?)?.toInt() ?? 1,
      diasSemana: enteros(json['diasSemana']),
      fechaFin: json['fechaFin'] as String?,
      maxRepeticiones: (json['maxRepeticiones'] as num?)?.toInt(),
      proximaOcurrencia: DateTime.tryParse(
        json['proximaOcurrencia'] as String? ?? '',
      ),
      puedeEditar: json['puedeEditar'] as bool? ?? false,
    );
  }
}

/// Página de `GET /api/recordatorios`.
class PaginaRecordatorios {
  const PaginaRecordatorios({required this.datos, required this.totalPaginas});

  final List<RecordatorioDto> datos;
  final int totalPaginas;

  factory PaginaRecordatorios.fromJson(Map<String, dynamic> json) =>
      PaginaRecordatorios(
        datos: (json['datos'] as List? ?? const <dynamic>[])
            .whereType<Map<String, dynamic>>()
            .map(RecordatorioDto.fromJson)
            .toList(growable: false),
        totalPaginas: (json['totalPaginas'] as num?)?.toInt() ?? 1,
      );
}

/// «Cada 2 semanas · Lun, Vie · hasta 2027-01-01» (como `formatearRepeticion` de la web).
String formatearRepeticion(RecordatorioDto r) {
  final n = r.intervalo;
  String base;
  switch (r.tipoRepeticion) {
    case TipoRepeticion.unaVez:
      base = 'Una sola vez';
    case TipoRepeticion.diaria:
      base = n == 1 ? 'Cada día' : 'Cada $n días';
    case TipoRepeticion.semanal:
      base = n == 1 ? 'Cada semana' : 'Cada $n semanas';
      final dias = ([
        ...r.diasSemana,
      ]..sort()).map((d) => diasSemanaCorto[d] ?? '$d').join(', ');
      if (dias.isNotEmpty) base = '$base · $dias';
    case TipoRepeticion.mensual:
      // Se repite el mismo día del mes que la fecha de inicio (`AAAA-MM-DD`).
      final dia = int.tryParse(r.fechaInicio.split('-').last) ?? '';
      base = '${n == 1 ? 'Cada mes' : 'Cada $n meses'} · día $dia';
    case TipoRepeticion.anual:
      base = n == 1 ? 'Cada año' : 'Cada $n años';
  }
  if (r.tipoRepeticion == TipoRepeticion.unaVez) return base;
  if (r.fechaFin != null) return '$base · hasta ${r.fechaFin}';
  if (r.maxRepeticiones != null) return '$base · ${r.maxRepeticiones} veces';
  return base;
}

/// Cuándo deja de repetirse.
enum ModoFin { nunca, fecha, repeticiones }

/// Valores del formulario; [aPayload] da el body de crear/actualizar como la web.
class RecordatorioFormValores {
  const RecordatorioFormValores({
    required this.titulo,
    this.descripcion = '',
    this.organizacionId,
    this.paraTodos = true,
    this.destinatarioIds = const <int>[],
    required this.fechaInicio,
    required this.horaLocal,
    this.tipoRepeticion = TipoRepeticion.unaVez,
    this.intervalo = 1,
    this.diasSemana = const <int>[1],
    this.modoFin = ModoFin.nunca,
    this.fechaFin = '',
    this.maxRepeticiones = 5,
  });

  final String titulo;
  final String descripcion;
  final int? organizacionId;
  final bool paraTodos;
  final List<int> destinatarioIds;
  final String fechaInicio;
  final String horaLocal;
  final TipoRepeticion tipoRepeticion;
  final int intervalo;
  final List<int> diasSemana;
  final ModoFin modoFin;
  final String fechaFin;
  final int maxRepeticiones;

  /// Nuevo: hoy a las 09:00, una sola vez.
  factory RecordatorioFormValores.vacio({DateTime? hoy}) {
    final d = hoy ?? DateTime.now();
    String dos(int n) => n.toString().padLeft(2, '0');
    return RecordatorioFormValores(
      titulo: '',
      fechaInicio: '${d.year}-${dos(d.month)}-${dos(d.day)}',
      horaLocal: '09:00',
    );
  }

  factory RecordatorioFormValores.desde(RecordatorioDto r) =>
      RecordatorioFormValores(
        titulo: r.titulo,
        descripcion: r.descripcion,
        organizacionId: r.organizacionId,
        paraTodos: r.paraTodos,
        destinatarioIds: r.destinatarioIds,
        fechaInicio: r.fechaInicio,
        horaLocal: r.horaLocal,
        tipoRepeticion: r.tipoRepeticion,
        intervalo: r.intervalo,
        diasSemana: r.diasSemana.isEmpty ? const <int>[1] : r.diasSemana,
        modoFin: r.fechaFin != null
            ? ModoFin.fecha
            : r.maxRepeticiones != null
            ? ModoFin.repeticiones
            : ModoFin.nunca,
        fechaFin: r.fechaFin ?? '',
        maxRepeticiones: r.maxRepeticiones ?? 5,
      );

  bool get _repite => tipoRepeticion != TipoRepeticion.unaVez;

  /// Primer error de las reglas cruzadas (las de un solo campo van en el form).
  String? validar() {
    if (organizacionId != null && !paraTodos && destinatarioIds.isEmpty) {
      return 'Elige al menos un destinatario o marca toda la organización.';
    }
    if (!_repite) return null;
    if (intervalo < 1 || intervalo > 365) {
      return 'El intervalo debe estar entre 1 y 365.';
    }
    if (tipoRepeticion == TipoRepeticion.semanal && diasSemana.isEmpty) {
      return 'Elige al menos un día de la semana.';
    }
    if (modoFin == ModoFin.fecha) {
      if (fechaFin.isEmpty) return 'Elige una fecha de fin.';
      // ISO `AAAA-MM-DD`: el orden de texto es el de las fechas.
      if (fechaFin.compareTo(fechaInicio) < 0) {
        return 'La fecha de fin no puede ser anterior al inicio.';
      }
    }
    if (modoFin == ModoFin.repeticiones &&
        (maxRepeticiones < 1 || maxRepeticiones > 10000)) {
      return 'Indica un número de veces entre 1 y 10000.';
    }
    return null;
  }

  /// Body de la API. Al editar no se envía `organizacionId` (no se puede cambiar).
  /// shortcut: no se envía `zonaHoraria`; al crear usa la del servidor y al
  /// editar se conserva. Si hay usuarios en otras zonas, añadir `flutter_timezone`.
  Map<String, dynamic> aPayload({required bool editando}) {
    final esOrg = organizacionId != null;
    return <String, dynamic>{
      'titulo': titulo.trim(),
      'descripcion': descripcion.trim(),
      if (!editando) 'organizacionId': organizacionId,
      'paraTodos': esOrg && paraTodos,
      'destinatarioIds': esOrg && !paraTodos ? destinatarioIds : <int>[],
      'fechaInicio': fechaInicio,
      'horaLocal': horaLocal,
      'tipoRepeticion': tipoRepeticion.valorApi,
      'intervalo': _repite ? intervalo : 1,
      'diasSemana': tipoRepeticion == TipoRepeticion.semanal
          ? diasSemana
          : <int>[],
      'fechaFin': _repite && modoFin == ModoFin.fecha ? fechaFin : null,
      'maxRepeticiones': _repite && modoFin == ModoFin.repeticiones
          ? maxRepeticiones
          : null,
    };
  }
}
