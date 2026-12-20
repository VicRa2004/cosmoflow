import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../theme/colores_noche_indigo.dart';
import '../theme/tema_app.dart';

/// Fila horizontal de filtros bajo el buscador (márgenes de pantalla).
class BarraFiltros extends StatelessWidget {
  const BarraFiltros({
    super.key,
    required this.children,
    this.padding = const EdgeInsets.fromLTRB(16, 0, 16, 12),
  });

  final List<Widget> children;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    scrollDirection: Axis.horizontal,
    padding: padding,
    child: Row(spacing: 8, children: children),
  );
}

/// Filtro de un solo valor como el `<Select>` de la web: muestra la opción
/// elegida (o [textoTodos]) y al pulsarlo abre un sheet con las opciones.
class FiltroDesplegable<T> extends StatelessWidget {
  const FiltroDesplegable({
    super.key,
    required this.titulo,
    required this.textoTodos,
    required this.opciones,
    required this.valor,
    required this.onChanged,
    this.icono,
  });

  /// Título del sheet («Estado», «Tag»…).
  final String titulo;

  /// Opción sin filtro («Todos los estados»); elegirla da `null`.
  final String textoTodos;
  final Map<T, String> opciones;
  final T? valor;
  final ValueChanged<T?> onChanged;
  final IconData? icono;

  Future<void> _abrir(BuildContext context) async {
    final elegido = await showModalBottomSheet<({T? valor})>(
      context: context,
      showDragHandle: true,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (ctx) {
        Widget opcion(T? v, String texto) => ListTile(
          title: Text(texto),
          trailing: v == valor
              ? Icon(LucideIcons.check, color: ctx.colores.indigoMarca)
              : null,
          onTap: () => Navigator.of(ctx).pop((valor: v)),
        );
        return ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.only(bottom: 16),
          children: <Widget>[
            Padding(
              padding: const EdgeInsets.fromLTRB(
                TemaApp.margenPantalla,
                0,
                TemaApp.margenPantalla,
                8,
              ),
              child: Text(titulo, style: Theme.of(ctx).textTheme.titleLarge),
            ),
            opcion(null, textoTodos),
            for (final e in opciones.entries) opcion(e.key, e.value),
          ],
        );
      },
    );
    if (elegido != null && elegido.valor != valor) onChanged(elegido.valor);
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final activo = valor != null;
    final color = activo ? colores.indigoMarca : colores.tintaSuave;
    return Semantics(
      button: true,
      label: '$titulo: ${opciones[valor] ?? textoTodos}',
      excludeSemantics: true,
      child: Material(
        color: activo ? colores.indigoSuave : colores.superficie,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(TemaApp.radioChip),
          side: BorderSide(
            color: activo
                ? colores.indigoMarca.withValues(alpha: 0.35)
                : colores.borde,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => _abrir(context),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 36),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                spacing: 6,
                children: <Widget>[
                  if (icono != null) Icon(icono, size: 15, color: color),
                  Text(
                    opciones[valor] ?? textoTodos,
                    style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      color: activo ? colores.indigoMarca : colores.tinta,
                    ),
                  ),
                  Icon(LucideIcons.chevronDown, size: 15, color: color),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
