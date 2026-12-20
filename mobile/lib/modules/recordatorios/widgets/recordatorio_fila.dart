import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../models/recordatorio_model.dart';

enum AccionRecordatorio { editar, pausar, activar, eliminar }

const _meses = <String>[
  'ene', 'feb', 'mar', 'abr', 'may', 'jun', //
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];

/// «5 dic 2026, 09:00» en la hora del dispositivo.
String _formatear(DateTime fecha) {
  final f = fecha.toLocal();
  String dos(int n) => n.toString().padLeft(2, '0');
  return '${f.day} ${_meses[f.month - 1]} ${f.year}, ${dos(f.hour)}:${dos(f.minute)}';
}

/// Fila de recordatorio: próximo aviso, repetición, ámbito y menú `⋮`.
class RecordatorioFila extends StatelessWidget {
  const RecordatorioFila({
    super.key,
    required this.recordatorio,
    required this.onAccion,
    this.puedeActualizar = false,
    this.puedeEliminar = false,
  });

  final RecordatorioDto recordatorio;
  final ValueChanged<AccionRecordatorio> onAccion;
  final bool puedeActualizar;
  final bool puedeEliminar;

  @override
  Widget build(BuildContext context) {
    final r = recordatorio;
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    final activo = r.estado == EstadoRecordatorio.activo;
    final editable = r.puedeEditar && puedeActualizar;
    final borrable = r.puedeEditar && puedeEliminar;
    final cuando = r.proximaOcurrencia != null
        ? 'Próximo: ${_formatear(r.proximaOcurrencia!)}'
        : '${r.fechaInicio} ${r.horaLocal}';
    final destinatarios = r.organizacionId == null
        ? null
        : r.paraTodos
        ? 'Toda la organización'
        : r.destinatarios.join(', ');
    final meta = textTheme.bodySmall?.copyWith(color: colores.tintaTenue);

    return InkWell(
      onTap: editable ? () => onAccion(AccionRecordatorio.editar) : null,
      child: Padding(
        padding: EdgeInsets.fromLTRB(16, 12, editable || borrable ? 4 : 16, 12),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            IconoCaja(
              icono: activo ? LucideIcons.bellRing : LucideIcons.bellOff,
              color: activo ? colores.indigoMarca : colores.tintaTenue,
              fondo: activo ? colores.indigoSuave : colores.elevada,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 3,
                children: <Widget>[
                  Text(
                    r.titulo,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: textTheme.bodyLarge?.copyWith(
                      fontWeight: FontWeight.w500,
                      color: activo ? null : colores.tintaSuave,
                    ),
                  ),
                  if (r.descripcion.isNotEmpty)
                    Text(
                      r.descripcion,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.bodySmall?.copyWith(
                        color: colores.tintaSuave,
                      ),
                    ),
                  Text(cuando, style: meta),
                  Text(formatearRepeticion(r), style: meta),
                  if (destinatarios != null && destinatarios.isNotEmpty)
                    Text(
                      destinatarios,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: meta,
                    ),
                  const SizedBox(height: 3),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: <Widget>[
                      if (!activo)
                        InsigniaPill(
                          texto: r.estado.etiqueta,
                          colorTexto: r.estado == EstadoRecordatorio.pausado
                              ? colores.amberAviso
                              : colores.tintaTenue,
                          colorFondo: r.estado == EstadoRecordatorio.pausado
                              ? colores.amberSuave
                              : colores.elevada,
                        ),
                      InsigniaPill(
                        texto: r.organizacionNombre ?? 'Personal',
                        icono: r.organizacionId == null
                            ? LucideIcons.user
                            : LucideIcons.building2,
                      ),
                    ],
                  ),
                ],
              ),
            ),
            if (editable || borrable)
              PopupMenuButton<AccionRecordatorio>(
                tooltip: 'Opciones',
                icon: Icon(
                  LucideIcons.ellipsisVertical,
                  size: 17,
                  color: colores.tintaTenue,
                ),
                onSelected: onAccion,
                itemBuilder: (_) => <PopupMenuEntry<AccionRecordatorio>>[
                  if (editable) ...<PopupMenuEntry<AccionRecordatorio>>[
                    const PopupMenuItem<AccionRecordatorio>(
                      value: AccionRecordatorio.editar,
                      child: Text('Editar'),
                    ),
                    if (activo)
                      const PopupMenuItem<AccionRecordatorio>(
                        value: AccionRecordatorio.pausar,
                        child: Text('Pausar'),
                      )
                    else
                      const PopupMenuItem<AccionRecordatorio>(
                        value: AccionRecordatorio.activar,
                        child: Text('Activar'),
                      ),
                  ],
                  if (borrable)
                    PopupMenuItem<AccionRecordatorio>(
                      value: AccionRecordatorio.eliminar,
                      child: Text(
                        'Eliminar',
                        style: TextStyle(color: colores.rosePeligro),
                      ),
                    ),
                ],
              ),
          ],
        ),
      ),
    );
  }
}
