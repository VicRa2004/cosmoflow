//! Wikilinks `[[Título]]`, `[[Título|alias]]` y `[[Título#sección]]`, como
//! `frontend/src/modules/adjuntos/editor/wikilinks.ts`.

use crate::api::codificar;
use crate::offline::decodificar_param;

const ESQUEMA: &str = "wikilink:";

/// Título de la nota a la que apunta un enlace `wikilink:…`; `None` si es otro enlace.
pub fn titulo_de_wikilink(href: &str) -> Option<String> {
    let destino = decodificar_param(href.strip_prefix(ESQUEMA)?);
    Some(sin_seccion(&destino).to_string())
}

fn sin_seccion(destino: &str) -> &str {
    destino.split(['#', '^']).next().unwrap_or(destino).trim()
}

/// Convierte los wikilinks en enlaces Markdown `[alias](wikilink:…)` para poder pulsarlos.
/// No toca el código ni los embebidos (`![[…]]`); admite el `\[\[` que guardaba el editor web.
pub fn convertir_wikilinks(markdown: &str) -> String {
    let mut salida = String::with_capacity(markdown.len());
    let mut resto = markdown;
    while let Some(c) = resto.chars().next() {
        let avance = if c == '`' {
            let n = largo_codigo(resto);
            salida.push_str(&resto[..n]);
            n
        } else if let Some(marca) = ["[[", r"\[\["].into_iter().find(|m| resto.starts_with(m)) {
            match leer_wikilink(&resto[marca.len()..]) {
                Some((enlace, n)) if !salida.ends_with('!') => {
                    salida.push_str(&enlace);
                    marca.len() + n
                }
                _ => {
                    salida.push_str(marca);
                    marca.len()
                }
            }
        } else {
            salida.push(c);
            c.len_utf8()
        };
        resto = &resto[avance..];
    }
    salida
}

/// Bytes que ocupa el código que empieza en el acento grave inicial de `s`.
fn largo_codigo(s: &str) -> usize {
    if let Some(dentro) = s.strip_prefix("```") {
        // Un bloque sin cerrar es código hasta el final, como en Markdown.
        return dentro.find("```").map_or(s.len(), |i| i + 6);
    }
    match s[1..].find(['`', '\n']) {
        Some(i) if s[1 + i..].starts_with('`') => i + 2,
        _ => 1,
    }
}

/// Enlace Markdown y bytes leídos hasta después de `]]`, a partir de lo que sigue a `[[`.
fn leer_wikilink(s: &str) -> Option<(String, usize)> {
    let fin = s.find(['[', ']'])?;
    if !s[fin..].starts_with("]]") {
        return None;
    }
    let (destino, alias) = match s[..fin].split_once('|') {
        Some((d, a)) => (d.trim(), Some(a.trim())),
        None => (s[..fin].trim(), None),
    };
    let titulo = sin_seccion(destino);
    let etiqueta = alias.unwrap_or(titulo);
    if titulo.is_empty() || etiqueta.is_empty() {
        return None;
    }
    Some((
        format!("[{etiqueta}]({ESQUEMA}{})", codificar(destino)),
        fin + 2,
    ))
}

#[cfg(test)]
mod tests {
    use super::{convertir_wikilinks, titulo_de_wikilink};

    #[test]
    fn convierte_titulo_alias_y_seccion() {
        assert_eq!(
            convertir_wikilinks("Ver [[Viaje (2026)]], [[Plan|el plan]] y [[Plan#Día 1]]."),
            "Ver [Viaje (2026)](wikilink:Viaje%20%282026%29), [el plan](wikilink:Plan) \
             y [Plan](wikilink:Plan%23D%C3%ADa%201)."
        );
        assert_eq!(
            convertir_wikilinks(r"\[\[Plan]] ñ"),
            "[Plan](wikilink:Plan) ñ"
        );
    }

    #[test]
    fn deja_igual_codigo_embebidos_y_lo_mal_escrito() {
        for texto in [
            "`[[Plan]]`",
            "```\n[[Plan]]\n```",
            "```\n[[Plan]] sin cerrar",
            "![[foto.png]]",
            "[[sin cerrar",
            "[[]] [[|alias]] [[Plan|]] [[#sección]]",
            "[enlace](https://x.mx) y [x]",
            "",
        ] {
            assert_eq!(convertir_wikilinks(texto), texto);
        }
        assert_eq!(
            convertir_wikilinks("un ` suelto [[Plan]]"),
            "un ` suelto [Plan](wikilink:Plan)"
        );
    }

    #[test]
    fn recupera_el_titulo_del_enlace() {
        assert_eq!(
            titulo_de_wikilink("wikilink:Plan%23D%C3%ADa%201").as_deref(),
            Some("Plan")
        );
        assert_eq!(titulo_de_wikilink("wikilink:100%").as_deref(), Some("100%"));
        assert_eq!(titulo_de_wikilink("https://x.mx"), None);
    }
}
