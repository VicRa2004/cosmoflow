import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/theme/tema_app.dart';
import '../models/carpeta_model.dart';
import 'icono_carpeta.dart';

/// Envuelve cada carpeta (o la raíz con `null`) para arrastrar y soltar.
typedef EnvolverCarpeta = Widget Function(int? carpetaId, Widget child);

/// Migas «Notas › A › B» de la vista Carpetas; cada una abre ese nivel y
/// acepta notas o carpetas soltadas encima.
class MigasCarpeta extends StatelessWidget {
  const MigasCarpeta({
    super.key,
    required this.ruta,
    required this.onIr,
    required this.envolver,
  });

  final List<CarpetaDto> ruta;
  final ValueChanged<int?> onIr;
  final EnvolverCarpeta envolver;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final estilo = Theme.of(context).textTheme.labelLarge;
    Widget miga(int? id, String texto, bool actual) => envolver(
      id,
      TextButton(
        onPressed: actual ? null : () => onIr(id),
        style: TextButton.styleFrom(
          minimumSize: const Size(0, 40),
          padding: const EdgeInsets.symmetric(horizontal: 8),
          foregroundColor: colores.tintaSuave,
          disabledForegroundColor: colores.tinta,
        ),
        child: Text(texto, style: estilo),
      ),
    );
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.fromLTRB(8, 0, 16, 8),
      child: Row(
        children: <Widget>[
          miga(null, 'Notas', ruta.isEmpty),
          for (var i = 0; i < ruta.length; i++) ...<Widget>[
            Icon(LucideIcons.chevronRight, size: 14, color: colores.tintaTenue),
            miga(ruta[i].id, ruta[i].nombre, i == ruta.length - 1),
          ],
        ],
      ),
    );
  }
}

/// Cuadrícula de carpetas de la vista Carpetas (dos columnas, como la web).
class CuadriculaCarpetas extends StatelessWidget {
  const CuadriculaCarpetas({
    super.key,
    required this.carpetas,
    required this.contar,
    required this.onAbrir,
    required this.envolver,
    this.menu,
  });

  final List<CarpetaDto> carpetas;
  final int Function(int carpetaId) contar;
  final ValueChanged<CarpetaDto> onAbrir;
  final EnvolverCarpeta envolver;
  final Widget? Function(CarpetaDto carpeta)? menu;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: TemaApp.margenPantalla),
      itemCount: carpetas.length,
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: 12,
        crossAxisSpacing: 12,
        mainAxisExtent: 112,
      ),
      itemBuilder: (context, i) {
        final carpeta = carpetas[i];
        final n = contar(carpeta.id);
        return envolver(
          carpeta.id,
          Material(
            color: colores.superficie,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(TemaApp.radioControl),
              side: BorderSide(color: colores.borde),
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: () => onAbrir(carpeta),
              child: Stack(
                children: <Widget>[
                  Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Container(
                          width: 36,
                          height: 36,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: colores.elevada,
                            borderRadius: BorderRadius.circular(
                              TemaApp.radioPequeno,
                            ),
                          ),
                          child: IconoCarpeta(carpeta: carpeta, size: 20),
                        ),
                        const Spacer(),
                        Text(
                          carpeta.nombre,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.titleSmall,
                        ),
                        Text(
                          n == 1 ? '1 elemento' : '$n elementos',
                          style: textTheme.bodySmall?.copyWith(
                            color: colores.tintaTenue,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (menu?.call(carpeta) case final Widget m)
                    Positioned(top: 0, right: 0, child: m),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
