import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/widgets/estados.dart';
import '../../tareas/api/tareas_api.dart';
import '../../tareas/models/estadisticas_tareas_model.dart';
import '../models/organizacion_models.dart';
import 'estadisticas_tareas_card.dart';

/// Pestaña de estadísticas de un equipo.
class EstadisticasEquipoTab extends StatefulWidget {
  const EstadisticasEquipoTab({
    super.key,
    required this.tareasApi,
    required this.miembros,
    required this.equipoId,
    this.onRefreshExtra,
    this.cargarAlIniciar = true,
  });

  final TareasApi tareasApi;
  final List<MiembroDto> miembros;
  final int equipoId;
  final Future<void> Function()? onRefreshExtra;
  final bool cargarAlIniciar;

  @override
  State<EstadisticasEquipoTab> createState() => _EstadisticasEquipoTabState();
}

class _EstadisticasEquipoTabState extends State<EstadisticasEquipoTab> {
  EstadisticasTareasDto? _estadisticas;
  bool _cargando = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.cargarAlIniciar) _cargar();
  }

  Future<void> _cargar() async {
    setState(() {
      _cargando = true;
      _error = null;
    });
    try {
      final datos = await widget.tareasApi.obtenerEstadisticas(
        equipoId: widget.equipoId,
      );
      if (mounted) setState(() => _estadisticas = datos);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'No se pudieron cargar las estadísticas.');
      }
    } finally {
      if (mounted) setState(() => _cargando = false);
    }
  }

  Future<void> _refrescar() async {
    await Future.wait<void>(<Future<void>>[
      _cargar(),
      if (widget.onRefreshExtra != null) widget.onRefreshExtra!(),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final nombres = <int, String>{
      for (final m in widget.miembros) m.usuarioId: m.nombre,
    };

    return RefreshIndicator(
      onRefresh: _refrescar,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 48),
        children: <Widget>[
          if (_cargando && _estadisticas == null)
            const EstadoCargando()
          else if (_error != null && _estadisticas == null)
            EstadoError(mensaje: _error!, onReintentar: _cargar)
          else if (_estadisticas != null)
            EstadisticasTareasCard(
              estadisticas: _estadisticas!,
              nombres: nombres,
              titulo: 'Tareas del equipo',
            )
          else
            const EstadoVacio(
              icono: LucideIcons.chartColumn,
              titulo: 'Sin estadísticas',
              mensaje: 'Desliza hacia abajo para actualizar los datos.',
            ),
        ],
      ),
    );
  }
}
