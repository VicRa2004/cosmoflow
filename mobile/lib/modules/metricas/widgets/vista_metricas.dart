import 'package:flutter/material.dart';

import '../../../core/widgets/estados.dart';
import '../../../core/widgets/filtro_desplegable.dart';
import '../../organizaciones/models/organizacion_models.dart';
import '../../tareas/api/tareas_api.dart';
import '../models/metricas_model.dart';
import 'panel_metricas.dart';

/// Métricas con filtros: las de una organización (periodo, proyecto, equipo y
/// persona) o, sin [organizacionId], las propias (solo periodo).
class VistaMetricas extends StatefulWidget {
  const VistaMetricas({
    super.key,
    required this.tareasApi,
    this.organizacionId,
    this.proyectos = const <ProyectoDto>[],
    this.equipos = const <EquipoDto>[],
    this.miembros = const <MiembroDto>[],
    this.nombresPropias,
    this.cargarAlIniciar = true,
  });

  final TareasApi tareasApi;
  final int? organizacionId;
  final List<ProyectoDto> proyectos;
  final List<EquipoDto> equipos;
  final List<MiembroDto> miembros;

  /// «Mis métricas»: nombres de las organizaciones y proyectos con entregas.
  final Future<NombresMetricas> Function(MetricasTareasDto)? nombresPropias;
  final bool cargarAlIniciar;

  @override
  State<VistaMetricas> createState() => _VistaMetricasState();
}

typedef NombresMetricas = ({
  Map<int, String> organizaciones,
  Map<int, String> proyectos,
});

class _VistaMetricasState extends State<VistaMetricas> {
  static const _semanasPorDefecto = 12;

  int? _semanas;
  int? _proyectoId;
  int? _equipoId;
  int? _responsableId;
  MetricasTareasDto? _metricas;
  late RangoDias _rango = periodo(_semanasPorDefecto, DateTime.now());
  NombresMetricas _propias = (
    organizaciones: const <int, String>{},
    proyectos: const <int, String>{},
  );
  int _peticion = 0;
  bool _cargando = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.cargarAlIniciar) _cargar();
  }

  Future<void> _cargar() async {
    // Descarta la respuesta de un filtro anterior si cambió entretanto.
    final peticion = ++_peticion;
    final rango = periodo(_semanas ?? _semanasPorDefecto, DateTime.now());
    setState(() {
      _cargando = true;
      _error = null;
    });
    try {
      final metricas = await widget.tareasApi.obtenerMetricas(
        rango: rango,
        organizacionId: widget.organizacionId,
        proyectoId: _proyectoId,
        equipoId: _equipoId,
        responsableId: _responsableId,
      );
      final propias = await widget.nombresPropias?.call(metricas);
      if (!mounted || peticion != _peticion) return;
      setState(() {
        _metricas = metricas;
        _rango = rango;
        _propias = propias ?? _propias;
      });
    } catch (_) {
      if (mounted && peticion == _peticion) {
        setState(() {
          _metricas = null;
          _error = 'No se pudieron cargar las métricas.';
        });
      }
    } finally {
      if (mounted && peticion == _peticion) setState(() => _cargando = false);
    }
  }

  void _filtrar(VoidCallback cambio) {
    setState(cambio);
    _cargar();
  }

  @override
  Widget build(BuildContext context) {
    final deOrganizacion = widget.organizacionId != null;
    final metricas = _metricas;

    return RefreshIndicator(
      onRefresh: _cargar,
      child: ListView(
        padding: const EdgeInsets.only(bottom: 48),
        children: <Widget>[
          BarraFiltros(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            children: <Widget>[
              FiltroDesplegable<int>(
                titulo: 'Periodo',
                textoTodos: 'Últimas $_semanasPorDefecto semanas',
                opciones: const <int, String>{
                  4: 'Últimas 4 semanas',
                  26: 'Últimos 6 meses',
                  52: 'Último año',
                },
                valor: _semanas,
                onChanged: (v) => _filtrar(() => _semanas = v),
              ),
              if (deOrganizacion) ...<Widget>[
                FiltroDesplegable<int>(
                  titulo: 'Proyecto',
                  textoTodos: 'Todos los proyectos',
                  opciones: {for (final p in widget.proyectos) p.id: p.nombre},
                  valor: _proyectoId,
                  onChanged: (v) => _filtrar(() => _proyectoId = v),
                ),
                FiltroDesplegable<int>(
                  titulo: 'Equipo',
                  textoTodos: 'Todos los equipos',
                  opciones: {for (final e in widget.equipos) e.id: e.nombre},
                  valor: _equipoId,
                  onChanged: (v) => _filtrar(() => _equipoId = v),
                ),
                FiltroDesplegable<int>(
                  titulo: 'Persona',
                  textoTodos: 'Todas las personas',
                  opciones: {
                    for (final m in widget.miembros) m.usuarioId: m.nombre,
                  },
                  valor: _responsableId,
                  onChanged: (v) => _filtrar(() => _responsableId = v),
                ),
              ],
            ],
          ),
          if (metricas != null)
            Opacity(
              opacity: _cargando ? 0.5 : 1,
              child: PanelMetricas(
                metricas: metricas,
                rango: _rango,
                proyectos: deOrganizacion
                    ? {for (final p in widget.proyectos) p.id: p.nombre}
                    : _propias.proyectos,
                usuarios: deOrganizacion
                    ? {for (final m in widget.miembros) m.usuarioId: m.nombre}
                    : null,
                organizaciones: deOrganizacion ? null : _propias.organizaciones,
                avance: widget.proyectos
                    .where((p) => _proyectoId == null || p.id == _proyectoId)
                    .toList(growable: false),
              ),
            )
          else if (_error != null)
            EstadoError(mensaje: _error!, onReintentar: _cargar)
          else
            const EstadoCargando(),
        ],
      ),
    );
  }
}
