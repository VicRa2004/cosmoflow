import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../../organizaciones/services/contexto_organizacion_cache.dart';
import '../models/tarea_model.dart';

/// Fila de lista de tarea: deslizar hacia la derecha completa, entrega o reabre
/// de forma uniforme; con título Inter, pills de metadatos, fijado y revisión.
class TareaFila extends StatelessWidget {
  const TareaFila({
    super.key,
    required this.tarea,
    required this.onTap,
    this.onLongPress,
    this.onAlternarCompletada,
    this.onAlternarFijada,
    this.onAprobar,
    this.onDevolver,
    this.yoId,
    this.mostrarEstado = true,
    this.puedeActualizar = true,
    this.modoSeleccion = false,
    this.seleccionada = false,
    this.animarSalida = false,
    this.ubicacion,
    this.responsables = const <String>[],
    this.pendienteSync = false,
  });

  final TareaDto tarea;
  final VoidCallback onTap;
  final VoidCallback? onLongPress;
  final VoidCallback? onAlternarCompletada;
  final VoidCallback? onAlternarFijada;
  final VoidCallback? onAprobar;
  final VoidCallback? onDevolver;
  final int? yoId;
  final bool mostrarEstado;
  final bool puedeActualizar;
  final bool modoSeleccion;
  final bool seleccionada;

  /// Si es `true` (p. ej. en Pendientes), deslizar retira la fila suavemente.
  final bool animarSalida;
  final UbicacionTarea? ubicacion;
  final List<String> responsables;
  final bool pendienteSync;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    final esEntrega = tarea.debeEntregarsePara(yoId);
    final enRevision = tarea.estado == EstadoTarea.enRevision;
    final completada = tarea.estado == EstadoTarea.completada;
    final puedeMarcar =
        puedeActualizar &&
        tarea.estado != EstadoTarea.cancelada &&
        !enRevision &&
        onAlternarCompletada != null;
    final puedeFijar = puedeActualizar && onAlternarFijada != null;
    final puedeRevisar =
        enRevision &&
        puedeActualizar &&
        (onDevolver != null || onAprobar != null);
    final esperandoRevision =
        enRevision &&
        puedeActualizar &&
        !puedeRevisar &&
        !tarea.esRevisor(yoId);
    final esDeslizable = !modoSeleccion && puedeMarcar;
    final mostrarSlotIzquierdo = modoSeleccion || !puedeMarcar;

    final colorFondo = seleccionada
        ? colores.indigoSuave.withValues(alpha: 0.6)
        : Colors.transparent;

    final fila = InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 240),
        curve: Curves.easeOut,
        color: colorFondo,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 62),
          child: Padding(
            padding: EdgeInsets.fromLTRB(
              mostrarSlotIzquierdo ? 6 : 16,
              10,
              (!modoSeleccion && puedeFijar) ? 6 : 16,
              10,
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: <Widget>[
                if (mostrarSlotIzquierdo) ...<Widget>[
                  SizedBox.square(
                    dimension: 48,
                    child: modoSeleccion
                        ? Checkbox(
                            value: seleccionada,
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(4),
                            ),
                            onChanged: (_) => onTap(),
                          )
                        : Icon(
                            enRevision
                                ? LucideIcons.hourglass
                                : tarea.estado == EstadoTarea.cancelada
                                ? LucideIcons.ban
                                : completada
                                ? LucideIcons.circleCheck
                                : LucideIcons.circle,
                            size: 20,
                            color: enRevision
                                ? colores.amberAviso
                                : completada
                                ? colores.emeraldExito
                                : colores.tintaTenue,
                          ),
                  ),
                  const SizedBox(width: 2),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Row(
                        children: <Widget>[
                          Expanded(
                            child: AnimatedDefaultTextStyle(
                              duration: const Duration(milliseconds: 220),
                              style: textTheme.bodyLarge!.copyWith(
                                fontWeight: FontWeight.w500,
                                decoration: completada
                                    ? TextDecoration.lineThrough
                                    : TextDecoration.none,
                                decorationColor: colores.tintaTenue,
                                color: completada
                                    ? colores.tintaTenue
                                    : colores.tinta,
                              ),
                              child: Text(
                                tarea.titulo,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ),
                          if (tarea.bloqueada) ...<Widget>[
                            const SizedBox(width: 6),
                            Icon(
                              LucideIcons.lock,
                              size: 14,
                              color: colores.amberAviso,
                              semanticLabel: 'Bloqueada',
                            ),
                          ],
                          if (tarea.recurrencia != null) ...<Widget>[
                            const SizedBox(width: 6),
                            Icon(
                              LucideIcons.repeat,
                              size: 14,
                              color: colores.indigoMarca,
                              semanticLabel:
                                  'Se repite: ${tarea.recurrencia!.etiqueta}',
                            ),
                          ],
                          if (pendienteSync || tarea.esLocal) ...<Widget>[
                            const SizedBox(width: 6),
                            Icon(
                              LucideIcons.cloudOff,
                              size: 14,
                              color: colores.amberAviso,
                              semanticLabel: 'Pendiente de sincronizar',
                            ),
                          ],
                        ],
                      ),
                      const SizedBox(height: 5),
                      _Metadatos(
                        tarea: tarea,
                        mostrarEstado: mostrarEstado,
                        ubicacion: ubicacion,
                        responsables: responsables,
                      ),
                      if (puedeRevisar && !modoSeleccion) ...<Widget>[
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: <Widget>[
                            if (onDevolver != null)
                              OutlinedButton.icon(
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(0, 36),
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 6,
                                  ),
                                ),
                                onPressed: onDevolver,
                                icon: const Icon(LucideIcons.undo2, size: 15),
                                label: const Text('Devolver'),
                              ),
                            if (onAprobar != null)
                              FilledButton.icon(
                                style: FilledButton.styleFrom(
                                  minimumSize: const Size(0, 36),
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 6,
                                  ),
                                ),
                                onPressed: onAprobar,
                                icon: const Icon(
                                  LucideIcons.circleCheck,
                                  size: 15,
                                ),
                                label: const Text('Aprobar'),
                              ),
                          ],
                        ),
                      ] else if (esperandoRevision &&
                          !modoSeleccion) ...<Widget>[
                        const SizedBox(height: 10),
                        OutlinedButton.icon(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(0, 36),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 6,
                            ),
                          ),
                          onPressed: null,
                          icon: const Icon(LucideIcons.hourglass, size: 15),
                          label: const Text('En revisión'),
                        ),
                      ],
                    ],
                  ),
                ),
                if (!modoSeleccion && puedeFijar)
                  IconButton(
                    tooltip: tarea.isFijada ? 'Desfijar tarea' : 'Fijar tarea',
                    onPressed: onAlternarFijada,
                    icon: Icon(
                      LucideIcons.pin,
                      size: 17,
                      color: tarea.isFijada
                          ? colores.indigoMarca
                          : colores.tintaTenue.withValues(alpha: 0.65),
                    ),
                  )
                else if (!modoSeleccion && tarea.isFijada)
                  Padding(
                    padding: const EdgeInsets.only(left: 8),
                    child: Icon(
                      LucideIcons.pin,
                      size: 16,
                      color: colores.indigoMarca,
                      semanticLabel: 'Fijada',
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );

    if (!esDeslizable) return fila;

    final bloqueada = tarea.bloqueada && !completada;
    final (fondoSwipe, tintaSwipe, iconoSwipe, textoSwipe) = completada
        ? (colores.elevada, colores.tinta, LucideIcons.rotateCcw, 'Reabrir')
        : esEntrega
        ? (
            colores.indigoMarca,
            colores.sobreAcento,
            LucideIcons.send,
            'Entregar',
          )
        : (
            colores.emeraldExito,
            colores.sobreAcento,
            LucideIcons.check,
            'Completar',
          );

    return Dismissible(
      key: ValueKey<String>('accion-tarea-${tarea.id}'),
      direction: bloqueada
          ? DismissDirection.none
          : DismissDirection.startToEnd,
      dismissThresholds: const <DismissDirection, double>{
        DismissDirection.startToEnd: 0.35,
      },
      background: Container(
        color: fondoSwipe,
        alignment: Alignment.centerLeft,
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(iconoSwipe, size: 18, color: tintaSwipe),
            const SizedBox(width: 8),
            Text(
              textoSwipe,
              style: textTheme.labelLarge?.copyWith(
                color: tintaSwipe,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
      confirmDismiss: (_) async {
        HapticFeedback.selectionClick();
        if (!animarSalida) {
          onAlternarCompletada?.call();
          return false;
        }
        return true;
      },
      onDismissed: (_) => onAlternarCompletada?.call(),
      child: fila,
    );
  }
}

class _Metadatos extends StatelessWidget {
  const _Metadatos({
    required this.tarea,
    required this.mostrarEstado,
    this.ubicacion,
    this.responsables = const <String>[],
  });

  final TareaDto tarea;
  final bool mostrarEstado;
  final UbicacionTarea? ubicacion;
  final List<String> responsables;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final (textoFecha, colorFecha, fondoFecha) = _vencimiento(colores);
    final (textoUbicacion, iconoUbicacion) = _etiquetaUbicacion();

    return Wrap(
      spacing: 6,
      runSpacing: 4,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: <Widget>[
        if (tarea.prioridad == PrioridadTarea.alta)
          InsigniaPill(
            texto: 'Alta',
            icono: LucideIcons.flag,
            colorTexto: colores.rosePeligro,
            colorFondo: colores.roseSuave,
          ),
        if (textoFecha != null)
          InsigniaPill(
            texto: textoFecha,
            icono: LucideIcons.calendar,
            colorTexto: colorFecha,
            colorFondo: fondoFecha,
          ),
        if (tarea.bloqueada)
          InsigniaPill(
            texto: 'Bloqueada',
            colorTexto: colores.amberAviso,
            colorFondo: colores.amberSuave,
          ),
        if (mostrarEstado)
          InsigniaPill(
            texto: tarea.estado.etiqueta,
            colorTexto: colores.tintaSuave,
            colorFondo: colores.elevada,
          ),
        if (textoUbicacion != null)
          InsigniaPill(
            texto: textoUbicacion,
            icono: iconoUbicacion,
            colorTexto: colores.indigoMarca,
            colorFondo: colores.indigoSuave,
          ),
        if (responsables.isNotEmpty)
          InsigniaPill(
            texto: responsables.join(', '),
            icono: responsables.length == 1
                ? LucideIcons.user
                : LucideIcons.users,
            colorTexto: colores.tintaSuave,
            colorFondo: colores.elevada,
          ),
      ],
    );
  }

  (String?, IconData?) _etiquetaUbicacion() {
    if (ubicacion != null) {
      return (ubicacion!.etiquetaCorta, ubicacion!.icono);
    }
    if (!tarea.isCompartida) return (null, null);
    if (tarea.equipoId != null) return ('Equipo', LucideIcons.users);
    if (tarea.proyectoId != null) return ('Proyecto', LucideIcons.folderKanban);
    return ('Organización', LucideIcons.building2);
  }

  (String?, Color, Color) _vencimiento(ColoresNocheIndigo colores) {
    final dia = tarea.fechaVencimiento;
    if (dia == null || dia.isEmpty) {
      return (null, colores.tintaTenue, colores.elevada);
    }
    final ahora = DateTime.now();
    final hoy = DateTime(ahora.year, ahora.month, ahora.day);
    final fecha = DateTime.tryParse(dia);
    if (fecha == null || !tarea.estado.isAbierta) {
      return (dia, colores.tintaTenue, colores.elevada);
    }
    final dias = fecha.difference(hoy).inDays;
    if (dias < 0) {
      return ('Vencida · $dia', colores.rosePeligro, colores.roseSuave);
    }
    if (dias == 0) return ('Hoy', colores.amberAviso, colores.amberSuave);
    if (dias == 1) return ('Mañana', colores.amberAviso, colores.amberSuave);
    return (dia, colores.tintaSuave, colores.elevada);
  }
}
