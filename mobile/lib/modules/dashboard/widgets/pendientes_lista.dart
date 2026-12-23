import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/offline/aviso_pendientes.dart';
import '../../../core/offline/cola_sin_conexion.dart';
import '../../../core/offline/conectividad_service.dart';
import '../../../core/offline/operacion_pendiente.dart';
import '../../../core/offline/sincronizador_offline.dart';
import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/estados.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../../organizaciones/services/contexto_organizacion_cache.dart';
import '../../tareas/models/tarea_model.dart';
import '../../tareas/widgets/tarea_fila.dart';

/// Contenido de las pestañas «Por hacer» y «Todas»: tareas abiertas agrupadas por vencimiento.
class ListaPorHacer extends StatelessWidget {
  const ListaPorHacer({
    super.key,
    required this.saludo,
    required this.total,
    required this.tareas,
    required this.ubicaciones,
    required this.cargando,
    required this.mensajeError,
    required this.puedeActualizar,
    required this.yoId,
    required this.cola,
    this.conectividad,
    this.sincronizador,
    required this.onRecargar,
    required this.onAbrir,
    required this.onAlternarCompletada,
    required this.onAlternarFijada,
    this.barraFiltros,
    this.hayFiltrosActivos = false,
    this.onLimpiarFiltros,
    this.tituloVacio = 'Nada pendiente',
    this.mensajeVacio =
        'Crea una tarea y aparecerá aquí, ordenada por vencimiento.',
  });

  final String saludo;
  final String tituloVacio;
  final String mensajeVacio;
  final Widget? barraFiltros;
  final bool hayFiltrosActivos;
  final VoidCallback? onLimpiarFiltros;
  final int total;
  final List<TareaDto> tareas;
  final Map<int, UbicacionTarea> ubicaciones;
  final bool cargando;
  final String? mensajeError;
  final bool puedeActualizar;
  final int? yoId;
  final ColaSinConexion? cola;
  final ConectividadService? conectividad;
  final SincronizadorOffline? sincronizador;
  final Future<void> Function() onRecargar;
  final ValueChanged<TareaDto> onAbrir;
  final ValueChanged<TareaDto> onAlternarCompletada;
  final ValueChanged<TareaDto> onAlternarFijada;

  List<_GrupoPendientes> _agruparPorVencimiento(ColoresNocheIndigo colores) {
    final ahora = DateTime.now();
    final hoy = DateTime(ahora.year, ahora.month, ahora.day);
    final vencidas = <TareaDto>[];
    final deHoy = <TareaDto>[];
    final proximas = <TareaDto>[];
    final sinFecha = <TareaDto>[];

    for (final tarea in tareas) {
      final raw = tarea.fechaVencimiento;
      final fecha = raw == null || raw.isEmpty ? null : DateTime.tryParse(raw);
      if (fecha == null) {
        sinFecha.add(tarea);
      } else {
        final dias = fecha.difference(hoy).inDays;
        if (dias < 0) {
          vencidas.add(tarea);
        } else if (dias == 0) {
          deHoy.add(tarea);
        } else {
          proximas.add(tarea);
        }
      }
    }

    return <_GrupoPendientes>[
      if (vencidas.isNotEmpty)
        _GrupoPendientes(
          titulo: 'Vencidas',
          color: colores.rosePeligro,
          tareas: vencidas,
        ),
      if (deHoy.isNotEmpty)
        _GrupoPendientes(
          titulo: 'Hoy',
          color: colores.amberAviso,
          tareas: deHoy,
        ),
      if (proximas.isNotEmpty)
        _GrupoPendientes(
          titulo: 'Próximas',
          color: colores.indigoMarca,
          tareas: proximas,
        ),
      if (sinFecha.isNotEmpty)
        _GrupoPendientes(
          titulo: 'Sin fecha',
          color: colores.tintaTenue,
          tareas: sinFecha,
        ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final resumen = total == 0
        ? '$saludo · Todo al día'
        : '$saludo · $total ${total == 1 ? 'pendiente' : 'pendientes'}';
    final grupos = _agruparPorVencimiento(colores);

    return RefreshIndicator(
      onRefresh: onRecargar,
      child: ListView(
        padding: const EdgeInsets.only(top: 8, bottom: 104),
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: Text(
              resumen,
              style: Theme.of(context).textTheme.bodySmall
                  ?.copyWith(color: colores.tintaTenue),
            ),
          ),
          ?barraFiltros,
          avisoPendientes(
            cola: cola,
            usuarioId: yoId,
            entidad: TipoEntidadOffline.tarea,
            conectividad: conectividad,
            sincronizador: sincronizador,
            onSincronizado: onRecargar,
          ),
          if (cargando)
            const EstadoCargando()
          else if (mensajeError != null)
            EstadoError(mensaje: mensajeError!, onReintentar: onRecargar)
          else if (tareas.isEmpty)
            hayFiltrosActivos
                ? EstadoVacio(
                    icono: LucideIcons.searchX,
                    titulo: 'No hay pendientes con estos filtros',
                    mensaje:
                        'Prueba a ajustar o limpiar los filtros para ver más tareas.',
                    accion: onLimpiarFiltros == null
                        ? null
                        : OutlinedButton(
                            onPressed: onLimpiarFiltros,
                            child: const Text('Limpiar filtros'),
                          ),
                  )
                : EstadoVacio(
                    icono: LucideIcons.listTodo,
                    titulo: tituloVacio,
                    mensaje: mensajeVacio,
                  )
          else
            for (final grupo in grupos) ...<Widget>[
              TarjetaSeccion(
                titulo: grupo.titulo,
                contador: grupo.tareas.length,
                colorTitulo: grupo.color,
                divisorIndent: 16,
                children: <Widget>[
                  for (final tarea in grupo.tareas)
                    TareaFila(
                      key: ValueKey<int>(tarea.id),
                      tarea: tarea,
                      yoId: yoId,
                      ubicacion: ubicaciones[tarea.id],
                      mostrarEstado: false,
                      puedeActualizar: puedeActualizar,
                      animarSalida: true,
                      pendienteSync:
                          yoId != null &&
                          (cola?.esPendiente(
                                yoId!,
                                TipoEntidadOffline.tarea,
                                tarea.id,
                              ) ??
                              false),
                      onTap: () => onAbrir(tarea),
                      onAlternarCompletada: () => onAlternarCompletada(tarea),
                      onAlternarFijada: () => onAlternarFijada(tarea),
                    ),
                ],
              ),
              const SizedBox(height: 20),
            ],
        ],
      ),
    );
  }
}

/// Lista compartida para las pestañas «Por revisar» y «Esperando revisión».
class ListaRevision extends StatelessWidget {
  const ListaRevision({
    super.key,
    required this.tareas,
    required this.ubicaciones,
    this.responsables = const <int, List<String>>{},
    required this.cargando,
    required this.mensajeError,
    required this.puedeActualizar,
    required this.yoId,
    required this.iconoVacio,
    required this.tituloVacio,
    required this.mensajeVacio,
    required this.onRecargar,
    required this.onAbrir,
    required this.onAlternarFijada,
    this.onAprobar,
    this.onDevolver,
  });

  final List<TareaDto> tareas;
  final Map<int, UbicacionTarea> ubicaciones;
  final Map<int, List<String>> responsables;
  final bool cargando;
  final String? mensajeError;
  final bool puedeActualizar;
  final int? yoId;
  final IconData iconoVacio;
  final String tituloVacio;
  final String mensajeVacio;
  final Future<void> Function() onRecargar;
  final ValueChanged<TareaDto> onAbrir;
  final ValueChanged<TareaDto> onAlternarFijada;
  final ValueChanged<TareaDto>? onAprobar;
  final ValueChanged<TareaDto>? onDevolver;

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: onRecargar,
      child: ListView(
        padding: const EdgeInsets.only(top: 12, bottom: 104),
        children: <Widget>[
          if (cargando)
            const EstadoCargando()
          else if (mensajeError != null)
            EstadoError(mensaje: mensajeError!, onReintentar: onRecargar)
          else if (tareas.isEmpty)
            EstadoVacio(
              icono: iconoVacio,
              titulo: tituloVacio,
              mensaje: mensajeVacio,
            )
          else
            TarjetaSeccion(
              divisorIndent: 56,
              children: <Widget>[
                for (final tarea in tareas)
                  TareaFila(
                    key: ValueKey<int>(tarea.id),
                    tarea: tarea,
                    yoId: yoId,
                    ubicacion: ubicaciones[tarea.id],
                    responsables: responsables[tarea.id] ?? const <String>[],
                    mostrarEstado: false,
                    puedeActualizar: puedeActualizar,
                    onTap: () => onAbrir(tarea),
                    onAlternarFijada: () => onAlternarFijada(tarea),
                    onAprobar: onAprobar == null
                        ? null
                        : () => onAprobar!(tarea),
                    onDevolver: onDevolver == null
                        ? null
                        : () => onDevolver!(tarea),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

class _GrupoPendientes {
  const _GrupoPendientes({
    required this.titulo,
    required this.color,
    required this.tareas,
  });

  final String titulo;
  final Color color;
  final List<TareaDto> tareas;
}
