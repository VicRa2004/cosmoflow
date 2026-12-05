import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../organizaciones/widgets/selector_color.dart';
import '../models/carpeta_model.dart';

/// Claves de icono que guarda la web (`ICONOS_CARPETA` en `IconoCarpeta.tsx`).
const Map<String, IconData> _iconos = <String, IconData>{
  'folder': LucideIcons.folder,
  'folder-open': LucideIcons.folderOpen,
  'archive': LucideIcons.archive,
  'book': LucideIcons.bookOpen,
  'notebook': LucideIcons.notebookPen,
  'lightbulb': LucideIcons.lightbulb,
  'star': LucideIcons.star,
  'target': LucideIcons.target,
  'briefcase': LucideIcons.briefcase,
  'house': LucideIcons.house,
  'plane': LucideIcons.plane,
  'palette': LucideIcons.palette,
  'flask': LucideIcons.flaskConical,
  'wallet': LucideIcons.wallet,
  'heart': LucideIcons.heart,
  'brain': LucideIcons.brain,
};

/// Icono Lucide de la carpeta en su color; clave desconocida o vacía: carpeta.
class IconoCarpeta extends StatelessWidget {
  const IconoCarpeta({super.key, required this.carpeta, this.size = 18});

  final CarpetaDto carpeta;
  final double size;

  @override
  Widget build(BuildContext context) => Icon(
    _iconos[carpeta.icono] ?? LucideIcons.folder,
    size: size,
    color: parsearColorHex(carpeta.color) ?? context.colores.tintaSuave,
  );
}
