import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/theme/tema_app.dart';

/// Nota o carpeta que se arrastra (mantener pulsado) hacia otra carpeta.
typedef ElementoArrastrado = ({bool esCarpeta, int id, String nombre});

/// Envuelve una fila o tarjeta para poder arrastrarla manteniéndola pulsada.
class Arrastrable extends StatelessWidget {
  const Arrastrable({
    super.key,
    required this.elemento,
    required this.child,
    this.onInicio,
    this.onFin,
  });

  final ElementoArrastrado elemento;
  final Widget child;
  final VoidCallback? onInicio;
  final VoidCallback? onFin;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    return LongPressDraggable<ElementoArrastrado>(
      data: elemento,
      onDragStarted: onInicio,
      onDragEnd: (_) => onFin?.call(),
      childWhenDragging: Opacity(opacity: 0.4, child: child),
      feedback: Material(
        color: colores.elevada,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(TemaApp.radioControl),
          side: BorderSide(color: colores.indigoMarca),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            spacing: 8,
            children: <Widget>[
              Icon(
                elemento.esCarpeta ? LucideIcons.folder : LucideIcons.fileText,
                size: 16,
                color: colores.indigoMarca,
              ),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 220),
                child: Text(
                  elemento.nombre,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.labelLarge,
                ),
              ),
            ],
          ),
        ),
      ),
      child: child,
    );
  }
}

/// Carpeta (o raíz, con [carpetaId] `null`) donde soltar lo arrastrado; se
/// resalta mientras el elemento está encima y [acepta] lo permite.
class SoltarEnCarpeta extends StatelessWidget {
  const SoltarEnCarpeta({
    super.key,
    required this.carpetaId,
    required this.acepta,
    required this.onSoltar,
    required this.child,
    this.radio = 0,
  });

  final int? carpetaId;
  final bool Function(ElementoArrastrado elemento, int? carpetaId) acepta;
  final void Function(ElementoArrastrado elemento, int? carpetaId) onSoltar;
  final Widget child;
  final double radio;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    return DragTarget<ElementoArrastrado>(
      onWillAcceptWithDetails: (d) => acepta(d.data, carpetaId),
      onAcceptWithDetails: (d) => onSoltar(d.data, carpetaId),
      builder: (context, candidatos, _) => AnimatedContainer(
        duration: const Duration(milliseconds: 120),
        decoration: BoxDecoration(
          color: candidatos.isEmpty ? null : colores.indigoSuave,
          borderRadius: BorderRadius.circular(radio),
          border: Border.all(
            color: candidatos.isEmpty
                ? Colors.transparent
                : colores.indigoMarca.withValues(alpha: 0.5),
          ),
        ),
        child: child,
      ),
    );
  }
}
