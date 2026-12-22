import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../tareas/models/tarea_model.dart';
import '../../tareas/widgets/tarea_form.dart';
import '../api/organizaciones_api.dart';
import '../models/organizacion_models.dart';

/// Tipo de destino dentro de una organización.
enum TipoUbicacionTarea { organizacion, equipo, proyecto }

/// Nombres legibles de dónde vive una tarea compartida (paridad con `DondeTarea` en web).
class UbicacionTarea {
  const UbicacionTarea({
    required this.organizacionId,
    required this.organizacionNombre,
    this.equipoId,
    this.equipoNombre,
    this.proyectoId,
    this.proyectoNombre,
  });

  final int organizacionId;
  final String organizacionNombre;
  final int? equipoId;
  final String? equipoNombre;
  final int? proyectoId;
  final String? proyectoNombre;

  TipoUbicacionTarea get tipo {
    if (equipoId != null) return TipoUbicacionTarea.equipo;
    if (proyectoId != null) return TipoUbicacionTarea.proyecto;
    return TipoUbicacionTarea.organizacion;
  }

  String? get grupoNombre => equipoNombre ?? proyectoNombre;

  /// Etiqueta corta para filas: `Organización · Equipo` / `Organización · Proyecto` / `Organización`.
  String get etiquetaCorta => <String>[
    organizacionNombre,
    if (grupoNombre != null && grupoNombre!.isNotEmpty) grupoNombre!,
  ].join(' · ');

  /// Etiqueta explícita del tipo de grupo (`Equipo`, `Proyecto` u `Organización`).
  String get etiquetaTipo => switch (tipo) {
    TipoUbicacionTarea.equipo => 'Equipo',
    TipoUbicacionTarea.proyecto => 'Proyecto',
    TipoUbicacionTarea.organizacion => 'Organización',
  };

  IconData get icono => switch (tipo) {
    TipoUbicacionTarea.equipo => LucideIcons.users,
    TipoUbicacionTarea.proyecto => LucideIcons.folderKanban,
    TipoUbicacionTarea.organizacion => LucideIcons.building2,
  };
}

class _DatosOrganizacion {
  const _DatosOrganizacion({
    required this.organizacion,
    required this.equipos,
    required this.proyectos,
    required this.miembros,
  });

  final OrganizacionDto? organizacion;
  final List<EquipoDto> equipos;
  final List<ProyectoDto> proyectos;
  final List<MiembroDto> miembros;
}

/// Resuelve y cachea en memoria los nombres de organización, equipos, proyectos
/// y miembros para mostrar la ubicación de tareas compartidas sin repetir llamadas.
class ContextoOrganizacionCache {
  ContextoOrganizacionCache({required this.organizacionesApi});

  final OrganizacionesApi organizacionesApi;
  final Map<int, _DatosOrganizacion> _cache = <int, _DatosOrganizacion>{};
  final Map<int, Future<_DatosOrganizacion?>> _enVuelo =
      <int, Future<_DatosOrganizacion?>>{};

  Future<T?> _intentar<T>(Future<T> Function() llamada) async {
    try {
      return await llamada();
    } catch (_) {
      return null;
    }
  }

  Future<_DatosOrganizacion?> _cargar(int organizacionId) {
    final existente = _cache[organizacionId];
    if (existente != null) return Future<_DatosOrganizacion?>.value(existente);
    return _enVuelo.putIfAbsent(organizacionId, () async {
      try {
        final orgFuture = _intentar(
          () => organizacionesApi.obtenerUna(organizacionId),
        );
        final equiposFuture = _intentar(
          () => organizacionesApi.obtenerEquipos(organizacionId),
        );
        final proyectosFuture = _intentar(
          () => organizacionesApi.obtenerProyectos(organizacionId),
        );
        final miembrosFuture = _intentar(
          () => organizacionesApi.obtenerMiembros(organizacionId),
        );

        final organizacion = await orgFuture;
        final equipos = await equiposFuture;
        final proyectos = await proyectosFuture;
        final miembros = await miembrosFuture;

        if (organizacion == null &&
            equipos == null &&
            proyectos == null &&
            miembros == null) {
          return null;
        }

        final datos = _DatosOrganizacion(
          organizacion: organizacion,
          equipos: equipos ?? const <EquipoDto>[],
          proyectos: proyectos ?? const <ProyectoDto>[],
          miembros: miembros ?? const <MiembroDto>[],
        );
        // Solo cacheamos si todo respondió bien; ante fallo parcial devolvemos
        // lo disponible pero permitimos reintentar en la siguiente consulta.
        if (organizacion != null &&
            equipos != null &&
            proyectos != null &&
            miembros != null) {
          _cache[organizacionId] = datos;
        }
        return datos;
      } finally {
        _enVuelo.remove(organizacionId);
      }
    });
  }

  /// Resuelve la ubicación legible de una tarea compartida, o `null` si es personal o falla.
  Future<UbicacionTarea?> resolverUbicacion({
    required int? organizacionId,
    int? equipoId,
    int? proyectoId,
  }) async {
    if (organizacionId == null) return null;
    final datos = await _cargar(organizacionId);
    final organizacion = datos?.organizacion;
    if (datos == null || organizacion == null) return null;
    final equipo = equipoId == null
        ? null
        : datos.equipos.where((e) => e.id == equipoId).firstOrNull;
    final proyecto = proyectoId == null
        ? null
        : datos.proyectos.where((p) => p.id == proyectoId).firstOrNull;
    return UbicacionTarea(
      organizacionId: organizacionId,
      organizacionNombre: organizacion.nombre,
      equipoId: equipoId,
      equipoNombre: equipo?.nombre,
      proyectoId: proyectoId,
      proyectoNombre: proyecto?.nombre,
    );
  }

  /// Resuelve las ubicaciones de una lista de tareas en paralelo (deduplicando por organización).
  Future<Map<int, UbicacionTarea>> resolverParaTareas(
    List<TareaDto> tareas,
  ) async {
    final orgIds = tareas.map((t) => t.organizacionId).whereType<int>().toSet();
    if (orgIds.isEmpty) return const <int, UbicacionTarea>{};
    final cargados = <int, _DatosOrganizacion>{};
    await Future.wait(
      orgIds.map((orgId) async {
        final datos = await _cargar(orgId);
        if (datos != null) cargados[orgId] = datos;
      }),
    );
    final resultado = <int, UbicacionTarea>{};
    for (final tarea in tareas) {
      final orgId = tarea.organizacionId;
      if (orgId == null) continue;
      final datos = cargados[orgId];
      final organizacion = datos?.organizacion;
      if (datos == null || organizacion == null) continue;
      final equipo = tarea.equipoId == null
          ? null
          : datos.equipos.where((e) => e.id == tarea.equipoId).firstOrNull;
      final proyecto = tarea.proyectoId == null
          ? null
          : datos.proyectos.where((p) => p.id == tarea.proyectoId).firstOrNull;
      resultado[tarea.id] = UbicacionTarea(
        organizacionId: orgId,
        organizacionNombre: organizacion.nombre,
        equipoId: tarea.equipoId,
        equipoNombre: equipo?.nombre,
        proyectoId: tarea.proyectoId,
        proyectoNombre: proyecto?.nombre,
      );
    }
    return resultado;
  }

  /// Devuelve los miembros cacheados (o los carga) para una organización.
  Future<List<MiembroDto>> obtenerMiembros(int organizacionId) async {
    final datos = await _cargar(organizacionId);
    return datos?.miembros ?? const <MiembroDto>[];
  }

  /// Resuelve los nombres de los responsables de cada tarea compartida
  /// (deduplicando y reutilizando la caché de miembros por organización).
  Future<Map<int, List<String>>> resolverResponsablesParaTareas(
    List<TareaDto> tareas,
  ) async {
    final orgIds = tareas
        .where((t) => t.responsableIds.isNotEmpty)
        .map((t) => t.organizacionId)
        .whereType<int>()
        .toSet();
    if (orgIds.isEmpty) return const <int, List<String>>{};
    final cargados = <int, _DatosOrganizacion>{};
    await Future.wait(
      orgIds.map((orgId) async {
        final datos = await _cargar(orgId);
        if (datos != null) cargados[orgId] = datos;
      }),
    );
    final resultado = <int, List<String>>{};
    for (final tarea in tareas) {
      final orgId = tarea.organizacionId;
      if (orgId == null || tarea.responsableIds.isEmpty) continue;
      final datos = cargados[orgId];
      if (datos == null) continue;
      final nombres = tarea.responsableIds
          .map(
            (id) => datos.miembros
                .where((m) => m.usuarioId == id)
                .firstOrNull
                ?.nombre,
          )
          .whereType<String>()
          .where((n) => n.isNotEmpty)
          .toList(growable: false);
      if (nombres.isNotEmpty) {
        resultado[tarea.id] = nombres;
      }
    }
    return resultado;
  }

  /// Devuelve los miembros elegibles para el destino de la tarea (RN-23):
  /// equipo, proyecto o toda la organización si no hay grupo específico.
  Future<List<ResponsableCandidato>> obtenerMencionables({
    required int organizacionId,
    int? equipoId,
    int? proyectoId,
  }) async {
    final datos = await _cargar(organizacionId);
    if (datos == null) return const <ResponsableCandidato>[];
    return filtrarMiembrosDestino(
      miembros: datos.miembros,
      equipos: datos.equipos,
      proyectos: datos.proyectos,
      equipoId: equipoId,
      proyectoId: proyectoId,
    );
  }
}
