/// Sesión activa del usuario (`GET /api/auth/sesiones`).
class SesionActivaDto {
  const SesionActivaDto({
    required this.id,
    required this.createdAt,
    required this.expiraEn,
    required this.isActual,
  });

  final int id;
  final DateTime createdAt;
  final DateTime expiraEn;
  final bool isActual;

  factory SesionActivaDto.fromJson(
    Map<String, dynamic> json,
  ) => SesionActivaDto(
    id: (json['id'] as num).toInt(),
    createdAt:
        DateTime.tryParse(json['createdAt'] as String? ?? '') ?? DateTime.now(),
    expiraEn:
        DateTime.tryParse(json['expiraEn'] as String? ?? '') ?? DateTime.now(),
    isActual: json['isActual'] as bool? ?? false,
  );
}

/// Estado de la verificación en dos pasos (`GET /api/auth/dos-pasos`).
class EstadoDosPasosDto {
  const EstadoDosPasosDto({
    required this.isActivo,
    required this.codigosRestantes,
  });

  final bool isActivo;
  final int codigosRestantes;

  factory EstadoDosPasosDto.fromJson(Map<String, dynamic> json) =>
      EstadoDosPasosDto(
        isActivo: json['isActivo'] as bool? ?? false,
        codigosRestantes: (json['codigosRestantes'] as num?)?.toInt() ?? 0,
      );
}

/// Datos de inicio de configuración TOTP (`POST /api/auth/dos-pasos/iniciar`).
class InicioDosPasosDto {
  const InicioDosPasosDto({required this.secreto, required this.uri});

  final String secreto;
  final String uri;

  factory InicioDosPasosDto.fromJson(Map<String, dynamic> json) =>
      InicioDosPasosDto(
        secreto: json['secreto'] as String? ?? '',
        uri: json['uri'] as String? ?? '',
      );
}

/// Estado de la suscripción iCalendar (`GET /api/calendario/suscripcion`).
class SuscripcionCalendarioDto {
  const SuscripcionCalendarioDto({required this.activa, this.creadaEn});

  final bool activa;
  final DateTime? creadaEn;

  factory SuscripcionCalendarioDto.fromJson(Map<String, dynamic> json) =>
      SuscripcionCalendarioDto(
        activa: json['activa'] as bool? ?? false,
        creadaEn: DateTime.tryParse(json['creadaEn'] as String? ?? ''),
      );
}

/// Área configurable en los alcances de un token personal o conexión MCP.
class AreaAlcanceToken {
  const AreaAlcanceToken({required this.clave, required this.etiqueta});

  final String clave;
  final String etiqueta;

  static const List<AreaAlcanceToken> todas = <AreaAlcanceToken>[
    AreaAlcanceToken(clave: 'tareas', etiqueta: 'Tareas, tags y plantillas'),
    AreaAlcanceToken(clave: 'notas', etiqueta: 'Notas y carpetas'),
    AreaAlcanceToken(clave: 'recordatorios', etiqueta: 'Recordatorios'),
    AreaAlcanceToken(clave: 'notificaciones', etiqueta: 'Notificaciones'),
    AreaAlcanceToken(
      clave: 'organizaciones',
      etiqueta: 'Organizaciones, equipos y proyectos',
    ),
  ];
}

/// Token personal o conexión OAuth/MCP (`GET /api/tokens-personales`).
class TokenPersonalDto {
  const TokenPersonalDto({
    required this.id,
    required this.nombre,
    required this.pista,
    required this.createdAt,
    this.ultimoUsoEn,
    this.esConexion = false,
    this.alcances,
  });

  final int id;
  final String nombre;
  final String pista;
  final DateTime createdAt;
  final DateTime? ultimoUsoEn;

  /// `true` cuando procede de una conexión OAuth (p. ej. Claude MCP).
  final bool esConexion;

  /// `null` indica acceso completo; lista de `<area>:leer|escribir` si está limitado.
  final List<String>? alcances;

  bool get esAccesoCompleto => alcances == null;

  /// Devuelve `''`, `'leer'` o `'escribir'` para un área dada.
  String nivelDe(String area) {
    final lista = alcances;
    if (lista == null) return '';
    if (lista.contains('$area:escribir')) return 'escribir';
    if (lista.contains('$area:leer')) return 'leer';
    return '';
  }

  factory TokenPersonalDto.fromJson(Map<String, dynamic> json) {
    final alcancesRaw = json['alcances'];
    final alcances = alcancesRaw is List
        ? alcancesRaw.whereType<String>().toList(growable: false)
        : null;
    return TokenPersonalDto(
      id: (json['id'] as num).toInt(),
      nombre: json['nombre'] as String? ?? '',
      pista: json['pista'] as String? ?? '',
      createdAt:
          DateTime.tryParse(json['createdAt'] as String? ?? '') ??
          DateTime.now(),
      ultimoUsoEn: DateTime.tryParse(json['ultimoUsoEn'] as String? ?? ''),
      esConexion: json['esConexion'] as bool? ?? false,
      alcances: alcances,
    );
  }
}

/// Respuesta al crear un token personal (`POST /api/tokens-personales`).
/// El valor [token] solo se muestra una vez.
class TokenPersonalCreadoDto {
  const TokenPersonalCreadoDto({required this.datos, required this.token});

  final TokenPersonalDto datos;
  final String token;

  factory TokenPersonalCreadoDto.fromJson(Map<String, dynamic> json) =>
      TokenPersonalCreadoDto(
        datos: TokenPersonalDto.fromJson(json),
        token: json['token'] as String? ?? '',
      );
}
