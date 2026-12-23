import 'package:flutter/material.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../../organizaciones/models/organizacion_models.dart';
import '../models/metricas_model.dart';
import 'graficos.dart';

/// Entregas, personas, tiempos y salud de unas métricas ya cargadas.
/// [usuarios] y [avance] solo en la organización; [organizaciones], solo en
/// «Mis métricas».
class PanelMetricas extends StatelessWidget {
  const PanelMetricas({
    super.key,
    required this.metricas,
    required this.rango,
    required this.proyectos,
    this.usuarios,
    this.organizaciones,
    this.avance = const <ProyectoDto>[],
  });

  final MetricasTareasDto metricas;
  final RangoDias rango;
  final Map<int, String> proyectos;
  final Map<int, String>? usuarios;
  final Map<int, String>? organizaciones;
  final List<ProyectoDto> avance;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    final m = metricas;

    Widget grupo(String subtitulo, Widget contenido) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: <Widget>[
        Text(
          subtitulo,
          style: textTheme.labelLarge?.copyWith(color: colores.tintaSuave),
        ),
        contenido,
      ],
    );
    Widget bloque(String titulo, List<Widget> hijos) => TarjetaSeccion(
      titulo: titulo,
      paddingInterno: const EdgeInsets.all(16),
      mostrarDivisores: false,
      children: <Widget>[
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 24,
          children: hijos,
        ),
      ],
    );

    final personas = <MetricasPersona>[...m.personas]
      ..sort((a, b) => b.completadas.compareTo(a.completadas));

    return Column(
      spacing: 24,
      children: <Widget>[
        bloque('Entregas', <Widget>[
          grupo(
            'Completadas por semana · ${m.completadas} en el periodo',
            BarrasSemana(cuentas: m.porSemana, rango: rango),
          ),
          grupo(
            'Completadas por proyecto · ciclo promedio',
            BarrasHorizontales(
              filas: <FilaBarra>[
                for (final p in m.porProyecto)
                  (
                    etiqueta: p.proyectoId == null
                        ? 'Sin proyecto'
                        : proyectos[p.proyectoId] ?? 'Proyecto',
                    valor: p.completadas,
                    extra: formatearHoras(p.ciclo),
                  ),
              ],
            ),
          ),
          if (organizaciones != null)
            grupo(
              'Completadas por organización',
              BarrasHorizontales(
                filas: <FilaBarra>[
                  for (final o in m.porOrganizacion)
                    (
                      etiqueta: o.organizacionId == null
                          ? 'Personales'
                          : organizaciones![o.organizacionId] ?? 'Organización',
                      valor: o.completadas,
                      extra: null,
                    ),
                ],
              ),
            ),
          if (avance.isNotEmpty)
            grupo(
              'Avance de cada proyecto',
              Column(
                spacing: 12,
                children: <Widget>[
                  for (final p in avance)
                    Column(
                      spacing: 6,
                      children: <Widget>[
                        Row(
                          spacing: 8,
                          children: <Widget>[
                            Expanded(
                              child: Text(
                                p.nombre,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: textTheme.bodyMedium,
                              ),
                            ),
                            Text(
                              '${p.progreso.completadas} de ${p.progreso.tareas}',
                              style: textTheme.bodySmall,
                            ),
                          ],
                        ),
                        BarraProgreso(valor: p.progreso.proporcion),
                      ],
                    ),
                ],
              ),
            ),
        ]),
        if (usuarios != null)
          bloque('Personas', <Widget>[
            if (personas.isEmpty)
              Text(
                'Nadie tiene tareas asignadas en este filtro.',
                style: textTheme.bodySmall,
              )
            else
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 14,
                children: <Widget>[
                  for (final p in personas)
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: 2,
                      children: <Widget>[
                        Text(
                          usuarios![p.usuarioId] ?? 'Antiguo miembro',
                          style: textTheme.bodyMedium,
                        ),
                        Text(
                          '${p.completadas} completadas · ${p.abiertas} abiertas · ciclo ${formatearHoras(p.ciclo)}',
                          style: textTheme.bodySmall,
                        ),
                      ],
                    ),
                ],
              ),
          ]),
        bloque('Tiempos', <Widget>[
          FilaCifras(
            porFila: 1,
            cifras: <Cifra>[
              Cifra(
                valor: formatearHoras(m.cicloHoras),
                etiqueta: 'Ciclo promedio',
                detalle: 'De empezada a completada',
              ),
              Cifra(
                valor: formatearHoras(m.revisionHoras),
                etiqueta: 'Tiempo en revisión',
                detalle: 'Última revisión hasta completarse',
              ),
              Cifra(
                valor: m.aTiempo == null
                    ? '—'
                    : '${(m.aTiempo! * 100).round()} %',
                etiqueta: 'Entregadas a tiempo',
                detalle: 'De ${m.conVencimiento} con vencimiento',
              ),
            ],
          ),
        ]),
        bloque('Salud', <Widget>[
          grupo(
            'De ${m.abiertas} abiertas',
            FilaCifras(
              cifras: <Cifra>[
                Cifra(
                  valor: '${m.vencidas}',
                  etiqueta: 'Vencidas',
                  alerta: m.vencidas > 0,
                ),
                Cifra(valor: '${m.bloqueadas}', etiqueta: 'Bloqueadas'),
                Cifra(
                  valor: '${m.sinResponsable}',
                  etiqueta: 'Sin responsable',
                ),
                Cifra(
                  valor: '${m.estancadas}',
                  etiqueta: 'Estancadas',
                  detalle: 'Sin cambios en 14 días',
                ),
              ],
            ),
          ),
          grupo(
            'Actividad: completadas por día',
            MapaActividad(cuentas: m.actividad, rango: rango),
          ),
        ]),
      ],
    );
  }
}
