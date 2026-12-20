import 'package:flutter/material.dart';
import 'package:flutter_markdown_plus/flutter_markdown_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/adjuntos_api.dart';
import '../theme/colores_noche_indigo.dart';
import '../theme/tema_app.dart';
import '../utils/wikilinks.dart';
import 'adjunto_imagen.dart';

/// Contenido Markdown de tareas y notas con la tipografía del tema.
/// Los enlaces http(s) y mailto se abren fuera de la app; los `[[wikilinks]]`
/// delegan en [onTapWikilink].
class ContenidoMarkdown extends StatelessWidget {
  const ContenidoMarkdown({
    super.key,
    required this.texto,
    this.adjuntosApi,
    this.onTapWikilink,
  });

  final String texto;
  final AdjuntosApi? adjuntosApi;
  final ValueChanged<String>? onTapWikilink;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final tema = Theme.of(context);
    if (texto.trim().isEmpty) {
      return Text(
        'Sin contenido.',
        style: tema.textTheme.bodyLarge?.copyWith(color: colores.tintaTenue),
      );
    }
    final hoja = MarkdownStyleSheet.fromTheme(tema).copyWith(
      p: tema.textTheme.bodyLarge,
      listBullet: tema.textTheme.bodyLarge,
      code: tema.textTheme.bodyMedium?.copyWith(
        fontFamily: 'monospace',
        backgroundColor: colores.elevada,
      ),
      codeblockDecoration: BoxDecoration(
        color: colores.elevada,
        borderRadius: BorderRadius.circular(TemaApp.radioPequeno),
      ),
      blockquoteDecoration: BoxDecoration(
        border: Border(left: BorderSide(color: colores.bordeFuerte, width: 3)),
      ),
      a: TextStyle(color: colores.indigoMarca),
      horizontalRuleDecoration: BoxDecoration(
        border: Border(top: BorderSide(color: colores.borde)),
      ),
      // #404: bordes y encabezado como en la web; los de por defecto apenas se ven.
      tableBorder: TableBorder.all(color: colores.bordeFuerte),
      tableHeadAlign: TextAlign.start,
      tableHead: tema.textTheme.bodyLarge?.copyWith(
        fontWeight: FontWeight.w600,
      ),
    );
    return MarkdownBody(
      data: convertirWikilinks(texto),
      selectable: true,
      styleSheet: hoja,
      onTapLink: (_, href, _) {
        if (href != null && href.startsWith('wikilink:')) {
          final titulo = tituloDeWikilink(href);
          if (titulo.isNotEmpty) onTapWikilink?.call(titulo);
          return;
        }
        abrirEnlace(context, href);
      },
      imageBuilder: (uri, title, alt) {
        final ruta = uri.toString();
        if (adjuntosApi != null && ruta.startsWith('/api/adjuntos/')) {
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: AdjuntoImagen(
              url: ruta,
              adjuntosApi: adjuntosApi!,
              alt: alt ?? title,
              alto: 200,
              fit: BoxFit.contain,
            ),
          );
        }
        return Image.network(
          ruta,
          errorBuilder: (_, _, _) => Text(
            alt?.isNotEmpty == true
                ? '[Imagen: $alt]'
                : '[Imagen no disponible]',
            style: tema.textTheme.bodySmall?.copyWith(
              color: colores.tintaTenue,
            ),
          ),
        );
      },
    );
  }

  /// Solo esquemas seguros: el contenido lo escribe el usuario.
  static const Set<String> esquemasPermitidos = <String>{
    'http',
    'https',
    'mailto',
  };

  static Future<void> abrirEnlace(BuildContext context, String? href) async {
    if (href != null && href.startsWith('mencion:')) return;
    final uri = href == null ? null : Uri.tryParse(href);
    final mensajero = ScaffoldMessenger.of(context);
    final abierto =
        uri != null &&
        esquemasPermitidos.contains(uri.scheme) &&
        await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!abierto) {
      mensajero.showSnackBar(
        const SnackBar(content: Text('No se pudo abrir el enlace.')),
      );
    }
  }
}
