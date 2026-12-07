import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../modules/notas/models/nota_model.dart';
import '../../modules/tareas/models/tarea_model.dart';
import '../theme/colores_noche_indigo.dart';
import '../theme/tema_app.dart';
import 'cola_sin_conexion.dart';
import 'conectividad_service.dart';
import 'operacion_pendiente.dart';
import 'sincronizador_offline.dart';

/// Muestra el estado offline / sincronización o cambios pendientes de una entidad
/// y avisa con [onSincronizado] cuando baja la cantidad pendiente.
class AvisoPendientes extends StatefulWidget {
  const AvisoPendientes({
    super.key,
    required this.cola,
    required this.usuarioId,
    required this.onSincronizado,
    this.entidad,
    this.conectividad,
    this.sincronizador,
  });

  final ColaSinConexion cola;
  final int usuarioId;
  final TipoEntidadOffline? entidad;
  final ConectividadService? conectividad;
  final SincronizadorOffline? sincronizador;
  final VoidCallback onSincronizado;

  @override
  State<AvisoPendientes> createState() => _AvisoPendientesState();
}

class _AvisoPendientesState extends State<AvisoPendientes> {
  late int _anterior = _contar();

  int _contar() {
    final e = widget.entidad;
    if (e != null) {
      return widget.cola.pendientesDeEntidad(widget.usuarioId, e).length;
    }
    return widget.cola.pendientesUsuario(widget.usuarioId).length;
  }

  void _alCambiar() {
    final ahora = _contar();
    if (ahora < _anterior) widget.onSincronizado();
    if (mounted) setState(() => _anterior = ahora);
  }

  @override
  void initState() {
    super.initState();
    widget.cola.addListener(_alCambiar);
    widget.conectividad?.addListener(_alCambiar);
    widget.sincronizador?.addListener(_alCambiar);
  }

  @override
  void dispose() {
    widget.cola.removeListener(_alCambiar);
    widget.conectividad?.removeListener(_alCambiar);
    widget.sincronizador?.removeListener(_alCambiar);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final sinRed =
        widget.conectividad != null && !widget.conectividad!.tieneRed;
    final sincronizando =
        widget.cola.sincronizando ||
        (widget.sincronizador?.sincronizando ?? false);
    final pendientes = _contar();

    if (!sinRed && !sincronizando && pendientes == 0) {
      return const SizedBox.shrink();
    }

    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;

    final (
      IconData icono,
      Color acento,
      Color fondo,
      String mensaje,
    ) = sincronizando
        ? (
            LucideIcons.refreshCw,
            colores.indigoMarca,
            colores.indigoSuave,
            pendientes > 0
                ? 'Sincronizando $pendientes ${pendientes == 1 ? 'cambio' : 'cambios'}…'
                : 'Sincronizando cambios…',
          )
        : sinRed
        ? (
            LucideIcons.cloudOff,
            colores.amberAviso,
            colores.amberSuave,
            pendientes > 0
                ? 'Sin conexión · $pendientes ${pendientes == 1 ? 'cambio local pendiente' : 'cambios locales pendientes'}.'
                : 'Sin conexión · tus cambios personales se guardan en el dispositivo.',
          )
        : (
            LucideIcons.cloudUpload,
            colores.amberAviso,
            colores.amberSuave,
            '$pendientes ${pendientes == 1 ? 'cambio pendiente' : 'cambios pendientes'} de subir.',
          );

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(
          color: fondo,
          borderRadius: BorderRadius.circular(TemaApp.radioControl),
          border: Border.all(color: acento.withValues(alpha: 0.35)),
        ),
        child: Row(
          children: <Widget>[
            Icon(icono, size: 17, color: acento),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                mensaje,
                style: textTheme.bodySmall?.copyWith(
                  color: colores.tinta,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
            if (!sinRed &&
                !sincronizando &&
                pendientes > 0 &&
                widget.sincronizador != null)
              TextButton(
                style: TextButton.styleFrom(
                  minimumSize: Size.zero,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                onPressed: () =>
                    widget.sincronizador!.sincronizar(forzarPull: true),
                child: const Text('Reintentar'),
              ),
          ],
        ),
      ),
    );
  }
}

/// [AvisoPendientes] con margen inferior, o nada si no hay cola o sesión.
Widget avisoPendientes({
  required ColaSinConexion? cola,
  required int? usuarioId,
  required VoidCallback onSincronizado,
  TipoEntidadOffline? entidad,
  ConectividadService? conectividad,
  SincronizadorOffline? sincronizador,
  String? ruta,
}) {
  if (cola == null || usuarioId == null) return const SizedBox.shrink();
  final tipo =
      entidad ??
      (ruta == '/tareas'
          ? TipoEntidadOffline.tarea
          : ruta == '/notas'
          ? TipoEntidadOffline.nota
          : null);
  return Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: AvisoPendientes(
      cola: cola,
      usuarioId: usuarioId,
      entidad: tipo,
      conectividad: conectividad,
      sincronizador: sincronizador,
      onSincronizado: onSincronizado,
    ),
  );
}

/// Tras crear: `creada == null` o `esLocal == true` significa que quedó guardado en local.
void avisarSiEncolada(BuildContext context, Object? creada) {
  final esLocal =
      creada == null ||
      (creada is NotaDto && creada.esLocal) ||
      (creada is TareaDto && creada.esLocal);
  if (!esLocal || !context.mounted) return;
  ScaffoldMessenger.of(context).showSnackBar(
    const SnackBar(
      content: Text('Sin conexión: se guardó y se sincronizará al volver.'),
    ),
  );
}
