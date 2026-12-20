final RegExp _patronWikilink = RegExp(
  r'(?<!\!)\[\[([^[\]|#^]+)([#^][^[\]|]*)?(?:\|([^[\]]+))?\]\]',
);
final RegExp _patronCodigo = RegExp(r'(```[\s\S]*?```|`[^`\n]*`)');
final RegExp _patronSeccion = RegExp(r'[#^].*$');

/// Codifica el destino de un wikilink como `wikilink:…` seguro para Markdown.
String hrefWikilink(String destino) {
  final codificado = Uri.encodeComponent(destino)
      .replaceAll('(', '%28')
      .replaceAll(')', '%29');
  return 'wikilink:$codificado';
}

String _decodificarSeguro(String texto) {
  try {
    return Uri.decodeComponent(texto);
  } catch (_) {
    return texto;
  }
}

/// Título de la nota a la que apunta un `href` `wikilink:…` (sin `#sección` ni `^bloque`).
String tituloDeWikilink(String href) {
  final cuerpo = href.startsWith('wikilink:')
      ? href.substring('wikilink:'.length)
      : href;
  return _decodificarSeguro(cuerpo).replaceAll(_patronSeccion, '').trim();
}

/// Aplica [transformar] únicamente al texto fuera de bloques o código inline.
String fueraDeCodigo(String markdown, String Function(String) transformar) {
  final buffer = StringBuffer();
  var inicio = 0;
  for (final match in _patronCodigo.allMatches(markdown)) {
    if (match.start > inicio) {
      buffer.write(transformar(markdown.substring(inicio, match.start)));
    }
    buffer.write(match.group(0));
    inicio = match.end;
  }
  if (inicio < markdown.length) {
    buffer.write(transformar(markdown.substring(inicio)));
  }
  return buffer.toString();
}

/// Convierte `[[Título]]`, `[[Título|alias]]` y `[[Título#sección]]` a enlaces
/// Markdown `[etiqueta](wikilink:…)` (ignorando embebidos `![[...]]` y código).
String convertirWikilinks(String markdown) {
  return fueraDeCodigo(markdown, (trozo) {
    return trozo.replaceAll(r'\[\[', '[[').replaceAllMapped(_patronWikilink, (
      match,
    ) {
      final titulo = match.group(1) ?? '';
      final seccion = match.group(2) ?? '';
      final alias = match.group(3);
      final destino = '$titulo$seccion'.trim();
      final etiqueta = (alias ?? titulo).trim();
      return '[$etiqueta](${hrefWikilink(destino)})';
    });
  });
}
