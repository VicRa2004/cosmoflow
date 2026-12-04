import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../models/tarea_model.dart';

/// Botón principal de acción sobre una tarea (paridad con `BotonCompletar` de la web):
/// «Entregar» si en equipo/proyecto la manda a revisión, «Marcar como completada»,
/// «Reabrir», o «Devolver» / «Aprobar» / «En revisión» cuando está en revisión.
class BotonAccionTarea extends StatelessWidget {
  const BotonAccionTarea({
    super.key,
    required this.tarea,
    required this.yoId,
    required this.puedeActualizar,
    required this.onAlternarCompletada,
    required this.onCambiarEstado,
  });

  final TareaDto tarea;
  final int? yoId;
  final bool puedeActualizar;
  final VoidCallback onAlternarCompletada;
  final ValueChanged<EstadoTarea> onCambiarEstado;

  @override
  Widget build(BuildContext context) {
    if (!puedeActualizar || tarea.estado == EstadoTarea.cancelada) {
      return const SizedBox.shrink();
    }

    final colores = context.colores;

    if (tarea.estado == EstadoTarea.enRevision) {
      if (!tarea.esRevisor(yoId)) {
        return OutlinedButton.icon(
          onPressed: null,
          icon: const Icon(LucideIcons.hourglass, size: 18),
          label: const Text('En revisión'),
        );
      }

      return Row(
        children: <Widget>[
          Expanded(
            child: OutlinedButton.icon(
              onPressed: () => onCambiarEstado(EstadoTarea.enProgreso),
              icon: const Icon(LucideIcons.undo2, size: 18),
              label: const Text('Devolver'),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: FilledButton.icon(
              onPressed: () => onCambiarEstado(EstadoTarea.completada),
              icon: const Icon(LucideIcons.circleCheck, size: 18),
              label: const Text('Aprobar'),
            ),
          ),
        ],
      );
    }

    final completada = tarea.estado == EstadoTarea.completada;
    final entrega = tarea.debeEntregarsePara(yoId);
    final bloqueada = tarea.bloqueada && !completada;

    return FilledButton.icon(
      style: completada
          ? FilledButton.styleFrom(
              backgroundColor: colores.superficie,
              foregroundColor: colores.tinta,
              side: BorderSide(color: colores.borde),
            )
          : null,
      onPressed: bloqueada ? null : onAlternarCompletada,
      icon: Icon(
        completada
            ? LucideIcons.rotateCcw
            : entrega
            ? LucideIcons.send
            : LucideIcons.check,
        size: 18,
      ),
      label: Text(
        completada
            ? 'Reabrir'
            : entrega
            ? 'Entregar'
            : 'Marcar como completada',
      ),
    );
  }
}
