import 'package:flutter/material.dart';

import '../../organizaciones/api/organizaciones_api.dart';
import '../../organizaciones/models/organizacion_models.dart';
import '../../tareas/api/tareas_api.dart';
import '../models/metricas_model.dart';
import '../widgets/vista_metricas.dart';

/// Vista `/metricas`: mis tareas personales y aquellas de las que soy responsable.
class MisMetricasPage extends StatelessWidget {
  const MisMetricasPage({
    super.key,
    required this.tareasApi,
    required this.organizacionesApi,
    this.cargarAlIniciar = true,
  });

  final TareasApi tareasApi;
  final OrganizacionesApi organizacionesApi;
  final bool cargarAlIniciar;

  /// Nombres de las organizaciones donde completé algo y de sus proyectos. Si no
  /// cargan, el panel usa un nombre genérico.
  Future<NombresMetricas> _nombres(MetricasTareasDto metricas) async {
    final ids = metricas.porOrganizacion
        .map((o) => o.organizacionId)
        .whereType<int>();
    if (ids.isEmpty) {
      return (organizaciones: <int, String>{}, proyectos: <int, String>{});
    }
    final organizaciones = organizacionesApi
        .obtenerTodas(limite: 100)
        .then((p) => p.datos)
        .catchError((_) => <OrganizacionDto>[]);
    final proyectos = await Future.wait(
      ids.map(
        (id) => organizacionesApi
            .obtenerProyectos(id)
            .catchError((_) => <ProyectoDto>[]),
      ),
    );
    return (
      organizaciones: <int, String>{
        for (final o in await organizaciones) o.id: o.nombre,
      },
      proyectos: <int, String>{
        for (final p in proyectos.expand((lista) => lista)) p.id: p.nombre,
      },
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Mis métricas')),
    body: VistaMetricas(
      tareasApi: tareasApi,
      nombresPropias: _nombres,
      cargarAlIniciar: cargarAlIniciar,
    ),
  );
}
