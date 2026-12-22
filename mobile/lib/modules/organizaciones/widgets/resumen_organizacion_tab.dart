import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../../metricas/widgets/graficos.dart';
import '../../tareas/api/tareas_api.dart';
import '../../tareas/models/actividad_tarea_model.dart';
import '../api/organizaciones_api.dart';
import '../models/organizacion_models.dart';
import 'selector_color.dart';

/// Portada de la organización: cifras, proyectos fijados y actividad reciente.
class ResumenOrganizacionTab extends StatefulWidget {
  const ResumenOrganizacionTab({
    super.key,
    required this.organizacionId,
    required this.tareasApi,
    required this.miembros,
    required this.equipos,
    required this.proyectos,
    required this.fijados,
    required this.onAbrirProyecto,
    required this.onRefresh,
    this.cargarAlIniciar = true,
  });

  final int organizacionId;
  final TareasApi tareasApi;
  final int miembros;
  final int equipos;
  final int proyectos;
  final List<ProyectoDto> fijados;
  final ValueChanged<ProyectoDto> onAbrirProyecto;
  final Future<void> Function() onRefresh;
  final bool cargarAlIniciar;

  @override
  State<ResumenOrganizacionTab> createState() => _ResumenOrganizacionTabState();
}

class _ResumenOrganizacionTabState extends State<ResumenOrganizacionTab> {
  PaginaActividadTarea? _actividad;
  bool _fallo = false;

  @override
  void initState() {
    super.initState();
    if (widget.cargarAlIniciar) _cargarActividad();
  }

  Future<void> _cargarActividad() async {
    try {
      final pagina = await widget.tareasApi.obtenerActividadOrganizacion(
        widget.organizacionId,
      );
      if (mounted) {
        setState(() {
          _actividad = pagina;
          _fallo = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _fallo = true);
    }
  }

  Widget _nota(String texto) => Padding(
    padding: const EdgeInsets.all(16),
    child: Text(texto, style: Theme.of(context).textTheme.bodySmall),
  );

  List<Widget> _filasActividad() {
    final actividad = _actividad;
    if (actividad == null) {
      return <Widget>[
        if (_fallo)
          ListTile(
            title: const Text('No se pudo cargar la actividad.'),
            trailing: TextButton(
              onPressed: _cargarActividad,
              child: const Text('Reintentar'),
            ),
          )
        else
          _nota('Cargando actividad…'),
      ];
    }
    if (actividad.datos.isEmpty) {
      return <Widget>[_nota('Aún no hay actividad.')];
    }
    return <Widget>[
      for (final e in actividad.datos)
        ListTile(
          title: Text(
            actividad.tareas[(e.datos['tareaId'] as num?)?.toInt()] ?? 'Tarea',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          subtitle: Text(
            '${describirActividad(e, actividad.nombres)} · ${formatoFechaActividad(e.ocurridoEn)}',
          ),
          onTap: switch (e.datos['tareaId']) {
            final num id => () => context.push('/tareas/${id.toInt()}'),
            _ => null,
          },
        ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: () => Future.wait<void>(<Future<void>>[
        widget.onRefresh(),
        _cargarActividad(),
      ]),
      child: ListView(
        padding: const EdgeInsets.only(top: 16, bottom: 48),
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: FilaCifras(
              porFila: 3,
              cifras: <Cifra>[
                Cifra(valor: '${widget.miembros}', etiqueta: 'Miembros'),
                Cifra(valor: '${widget.equipos}', etiqueta: 'Equipos'),
                Cifra(valor: '${widget.proyectos}', etiqueta: 'Proyectos'),
              ],
            ),
          ),
          const SizedBox(height: 24),
          TarjetaSeccion(
            titulo: 'Proyectos fijados',
            children: <Widget>[
              if (widget.fijados.isEmpty)
                _nota(
                  'Fija hasta $maxProyectosFijados proyectos con la estrella de la pestaña Proyectos para verlos aquí.',
                ),
              for (final p in widget.fijados)
                InkWell(
                  onTap: () => widget.onAbrirProyecto(p),
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      spacing: 8,
                      children: <Widget>[
                        Row(
                          spacing: 8,
                          children: <Widget>[
                            PuntoColor(color: p.color),
                            Expanded(
                              child: Text(
                                p.nombre,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context).textTheme.bodyLarge,
                              ),
                            ),
                            Text(
                              '${p.progreso.completadas} de ${p.progreso.tareas}',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                        BarraProgreso(
                          valor: p.progreso.proporcion,
                          color: parsearColorHex(p.color),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 24),
          TarjetaSeccion(
            titulo: 'Actividad reciente',
            children: _filasActividad(),
          ),
        ],
      ),
    );
  }
}

/// Punto con el color de la entidad; sin color, neutro.
class PuntoColor extends StatelessWidget {
  const PuntoColor({super.key, this.color});

  final String? color;

  @override
  Widget build(BuildContext context) => Container(
    width: 10,
    height: 10,
    decoration: BoxDecoration(
      color: parsearColorHex(color) ?? context.colores.bordeFuerte,
      shape: BoxShape.circle,
    ),
  );
}

/// Estrella que fija un proyecto. Con el máximo alcanzado solo deja desfijar.
class BotonFijarProyecto extends StatelessWidget {
  const BotonFijarProyecto({
    super.key,
    required this.proyectoId,
    required this.fijados,
    required this.onAlternar,
  });

  final int proyectoId;
  final List<int> fijados;
  final VoidCallback onAlternar;

  @override
  Widget build(BuildContext context) {
    final fijado = fijados.contains(proyectoId);
    final lleno = !fijado && fijados.length >= maxProyectosFijados;
    return IconButton(
      tooltip: fijado ? 'Desfijar proyecto' : 'Fijar proyecto',
      isSelected: fijado,
      icon: Icon(
        fijado ? Icons.star_rounded : Icons.star_outline_rounded,
        color: fijado ? context.colores.amberAviso : context.colores.tintaTenue,
      ),
      // Se avisa en lugar de deshabilitar: en táctil un botón apagado no explica nada.
      onPressed: lleno
          ? () => ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text(
                  'Máximo $maxProyectosFijados proyectos fijados. Desfija uno antes.',
                ),
              ),
            )
          : onAlternar,
    );
  }
}
