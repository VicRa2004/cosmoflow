import '../../tareas/models/tarea_model.dart';

/// Presets de fecha de vencimiento para la vista Pendientes.
enum PresetVencimientoPendientes {
  vencidas('Vencidas'),
  hoy('Hoy'),
  semana('Esta semana'),
  rango('Rango personalizado'),
  sinFecha('Sin fecha');

  const PresetVencimientoPendientes(this.etiqueta);
  final String etiqueta;
}

/// Tipo (dónde vive la tarea) para filtrar Pendientes.
enum TipoDestinoPendientes {
  personal('personal', 'Personal'),
  organizacion('organizacion', 'Organización'),
  equipo('equipo', 'Equipo'),
  proyecto('proyecto', 'Proyecto');

  const TipoDestinoPendientes(this.valorApi, this.etiqueta);
  final String valorApi;
  final String etiqueta;
}

/// Estado inmutable de filtros combinables para Pendientes (`Por hacer` / `Todas`).
class FiltrosPendientes {
  const FiltrosPendientes({
    this.vencimiento,
    this.venceDesde,
    this.venceHasta,
    this.tipo,
    this.destino,
    this.prioridad,
    this.estado,
    this.tagId,
  });

  final PresetVencimientoPendientes? vencimiento;
  final String? venceDesde;
  final String? venceHasta;
  final TipoDestinoPendientes? tipo;

  /// Codifica un ámbito concreto: `o:<org>`, `e:<org>:<id>` o `p:<org>:<id>`.
  final String? destino;
  final PrioridadTarea? prioridad;
  final EstadoTarea? estado;
  final int? tagId;

  static String diaLocal(DateTime fecha) {
    final y = fecha.year.toString().padLeft(4, '0');
    final m = fecha.month.toString().padLeft(2, '0');
    final d = fecha.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }

  static ({TipoDestinoPendientes tipo, int organizacionId, int? id})?
  parsearDestino(String? destino) {
    if (destino == null || destino.isEmpty) return null;
    final partes = destino.split(':');
    if (partes.length < 2) return null;
    final orgId = int.tryParse(partes[1]);
    if (orgId == null || orgId <= 0) return null;
    switch (partes[0]) {
      case 'o':
        return (
          tipo: TipoDestinoPendientes.organizacion,
          organizacionId: orgId,
          id: null,
        );
      case 'e':
        if (partes.length < 3) return null;
        final eqId = int.tryParse(partes[2]);
        if (eqId == null || eqId <= 0) return null;
        return (
          tipo: TipoDestinoPendientes.equipo,
          organizacionId: orgId,
          id: eqId,
        );
      case 'p':
        if (partes.length < 3) return null;
        final prId = int.tryParse(partes[2]);
        if (prId == null || prId <= 0) return null;
        return (
          tipo: TipoDestinoPendientes.proyecto,
          organizacionId: orgId,
          id: prId,
        );
      default:
        return null;
    }
  }

  bool get sinFechaApi => vencimiento == PresetVencimientoPendientes.sinFecha;

  String? venceDesdeApi([DateTime? hoy]) {
    final base = hoy ?? DateTime.now();
    switch (vencimiento) {
      case PresetVencimientoPendientes.hoy:
        return diaLocal(base);
      case PresetVencimientoPendientes.semana:
        final diasDesdeLunes = base.weekday - DateTime.monday;
        return diaLocal(
          DateTime(base.year, base.month, base.day - diasDesdeLunes),
        );
      case PresetVencimientoPendientes.rango:
        return venceDesde;
      case PresetVencimientoPendientes.vencidas:
      case PresetVencimientoPendientes.sinFecha:
      case null:
        return null;
    }
  }

  String? venceHastaApi([DateTime? hoy]) {
    final base = hoy ?? DateTime.now();
    switch (vencimiento) {
      case PresetVencimientoPendientes.vencidas:
        return diaLocal(DateTime(base.year, base.month, base.day - 1));
      case PresetVencimientoPendientes.hoy:
        return diaLocal(base);
      case PresetVencimientoPendientes.semana:
        final diasDesdeLunes = base.weekday - DateTime.monday;
        final lunes = DateTime(base.year, base.month, base.day - diasDesdeLunes);
        return diaLocal(DateTime(lunes.year, lunes.month, lunes.day + 6));
      case PresetVencimientoPendientes.rango:
        if (venceDesde != null &&
            venceHasta != null &&
            venceDesde!.compareTo(venceHasta!) > 0) {
          return venceDesde;
        }
        return venceHasta;
      case PresetVencimientoPendientes.sinFecha:
      case null:
        return null;
    }
  }

  int? get organizacionSeleccionadaId => parsearDestino(destino)?.organizacionId;

  int? get organizacionIdApi {
    final parsed = parsearDestino(destino);
    return parsed?.tipo == TipoDestinoPendientes.organizacion
        ? parsed!.organizacionId
        : null;
  }

  int? get equipoIdApi {
    final parsed = parsearDestino(destino);
    return parsed?.tipo == TipoDestinoPendientes.equipo ? parsed!.id : null;
  }

  int? get proyectoIdApi {
    final parsed = parsearDestino(destino);
    return parsed?.tipo == TipoDestinoPendientes.proyecto ? parsed!.id : null;
  }

  bool get hayFiltrosActivos => cantidadActivos > 0;

  int get cantidadActivos {
    var total = 0;
    if (vencimiento != null &&
        (vencimiento != PresetVencimientoPendientes.rango ||
            venceDesde != null ||
            venceHasta != null)) {
      total += 1;
    }
    if (tipo != null) total += 1;
    if (destino != null && destino!.isNotEmpty) total += 1;
    if (prioridad != null) total += 1;
    if (estado != null) total += 1;
    if (tagId != null) total += 1;
    return total;
  }

  FiltrosPendientes limpiar() => const FiltrosPendientes();

  FiltrosPendientes conVencimiento(
    PresetVencimientoPendientes? nuevo, {
    String? desde,
    String? hasta,
  }) {
    final esRango = nuevo == PresetVencimientoPendientes.rango;
    return FiltrosPendientes(
      vencimiento: nuevo,
      venceDesde: esRango ? desde : null,
      venceHasta: esRango ? hasta : null,
      tipo: tipo,
      destino: destino,
      prioridad: prioridad,
      estado: estado,
      tagId: tagId,
    );
  }

  FiltrosPendientes conTipo(TipoDestinoPendientes? nuevo) {
    final parsed = parsearDestino(destino);
    final mantenerDestino =
        nuevo == null ||
        (nuevo != TipoDestinoPendientes.personal && parsed?.tipo == nuevo);
    return FiltrosPendientes(
      vencimiento: vencimiento,
      venceDesde: venceDesde,
      venceHasta: venceHasta,
      tipo: nuevo,
      destino: mantenerDestino ? destino : null,
      prioridad: prioridad,
      estado: estado,
      tagId: nuevo == TipoDestinoPendientes.personal ? null : tagId,
    );
  }

  FiltrosPendientes conDestino(String? nuevo) {
    final parsed = parsearDestino(nuevo);
    final tipoCompatible =
        parsed == null || tipo == null || tipo == parsed.tipo;
    return FiltrosPendientes(
      vencimiento: vencimiento,
      venceDesde: venceDesde,
      venceHasta: venceHasta,
      tipo: tipoCompatible ? tipo : null,
      destino: nuevo,
      prioridad: prioridad,
      estado: estado,
      tagId: null,
    );
  }

  FiltrosPendientes conPrioridad(PrioridadTarea? nueva) => FiltrosPendientes(
    vencimiento: vencimiento,
    venceDesde: venceDesde,
    venceHasta: venceHasta,
    tipo: tipo,
    destino: destino,
    prioridad: nueva,
    estado: estado,
    tagId: tagId,
  );

  FiltrosPendientes conEstado(EstadoTarea? nuevo) => FiltrosPendientes(
    vencimiento: vencimiento,
    venceDesde: venceDesde,
    venceHasta: venceHasta,
    tipo: tipo,
    destino: destino,
    prioridad: prioridad,
    estado: nuevo,
    tagId: tagId,
  );

  FiltrosPendientes conTag(int? nuevo) => FiltrosPendientes(
    vencimiento: vencimiento,
    venceDesde: venceDesde,
    venceHasta: venceHasta,
    tipo: tipo,
    destino: destino,
    prioridad: prioridad,
    estado: estado,
    tagId: nuevo,
  );
}
