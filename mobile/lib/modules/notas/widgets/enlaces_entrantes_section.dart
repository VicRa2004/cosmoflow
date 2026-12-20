import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../models/nota_model.dart';

/// Sección «Enlazada desde» (backlinks): notas del mismo ámbito que contienen
/// un `[[wikilink]]` apuntando a la nota actual.
class EnlacesEntrantesSection extends StatelessWidget {
  const EnlacesEntrantesSection({
    super.key,
    required this.enlaces,
    required this.onAbrir,
  });

  final List<EnlaceEntranteDto> enlaces;
  final ValueChanged<EnlaceEntranteDto> onAbrir;

  @override
  Widget build(BuildContext context) {
    if (enlaces.isEmpty) return const SizedBox.shrink();
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;

    return TarjetaSeccion(
      titulo: 'Enlazada desde',
      contador: enlaces.length,
      margin: EdgeInsets.zero,
      divisorIndent: 52,
      children: <Widget>[
        for (final enlace in enlaces)
          ListTile(
            onTap: () => onAbrir(enlace),
            leading: Icon(
              LucideIcons.fileText,
              size: 18,
              color: colores.indigoMarca,
            ),
            title: Text(
              enlace.titulo,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w500),
            ),
            trailing: Icon(
              LucideIcons.chevronRight,
              size: 18,
              color: colores.tintaTenue,
            ),
          ),
      ],
    );
  }
}
