//! Importar de Obsidian, como `ImportarObsidianDialog` de la web: `.md` sueltos o una carpeta
//! (vault) entera, conservando su árbol, en la carpeta abierta. Necesita conexión.

use std::path::{Path, PathBuf};

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    button::{Button, ButtonVariants as _},
    notification::Notification,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::NotasView;

/// Límites de `POST /api/notas/importar`: notas por petición, contenido, título, nombre de
/// carpeta (en unidades UTF-16, como los cuenta el backend) y niveles de carpetas.
const LOTE: usize = 200;
const MAX_CONTENIDO: usize = 100_000;
const MAX_TITULO: usize = 255;
const MAX_NOMBRE_CARPETA: usize = 120;
const MAX_NIVELES: usize = 20;

#[derive(Debug, Clone, PartialEq, Serialize)]
struct NotaImportada {
    /// Ruta de carpetas desde el destino.
    carpeta: Vec<String>,
    titulo: String,
    contenido: String,
}

#[derive(Deserialize)]
struct Resultado {
    carpetas: u64,
}

#[derive(Default)]
struct Lectura {
    notas: Vec<NotaImportada>,
    /// Archivos que superan lo que admite el backend.
    largas: Vec<String>,
    hondas: Vec<String>,
}

fn recortar(texto: &str, maximo: usize) -> &str {
    let mut unidades = 0;
    let fin = texto
        .char_indices()
        .find(|(_, c)| {
            unidades += c.len_utf16();
            unidades > maximo
        })
        .map_or(texto.len(), |(i, _)| i);
    texto[..fin].trim()
}

/// Añade un `.md`; `ruta` son las carpetas desde lo elegido. Se saltan las ocultas
/// (`.obsidian`, `.trash`) y lo que no es Markdown; el contenido va tal cual.
fn leer_archivo(archivo: &Path, ruta: &[String], lectura: &mut Lectura) -> std::io::Result<()> {
    let Some(nombre) = archivo.file_name().map(|n| n.to_string_lossy()) else {
        return Ok(());
    };
    let base = nombre.len().checked_sub(3).filter(|&i| {
        nombre
            .get(i..)
            .is_some_and(|ext| ext.eq_ignore_ascii_case(".md"))
    });
    let Some(base) = base else {
        return Ok(());
    };
    if ruta.iter().any(|p| p.starts_with('.')) {
        return Ok(());
    }
    let bytes = std::fs::read(archivo)?;
    let texto = String::from_utf8_lossy(&bytes);
    let contenido = texto.strip_prefix('\u{feff}').unwrap_or(&texto);
    if contenido.encode_utf16().count() > MAX_CONTENIDO {
        lectura.largas.push(nombre.into_owned());
    } else if ruta.len() > MAX_NIVELES {
        lectura.hondas.push(nombre.into_owned());
    } else {
        let titulo = recortar(&nombre[..base], MAX_TITULO);
        lectura.notas.push(NotaImportada {
            carpeta: ruta
                .iter()
                .map(|p| recortar(p, MAX_NOMBRE_CARPETA).to_string())
                .filter(|p| !p.is_empty())
                .collect(),
            titulo: if titulo.is_empty() {
                "Sin título".into()
            } else {
                titulo.into()
            },
            contenido: contenido.into(),
        });
    }
    Ok(())
}

fn recorrer(carpeta: &Path, ruta: &mut Vec<String>, lectura: &mut Lectura) -> std::io::Result<()> {
    let mut entradas = std::fs::read_dir(carpeta)?.collect::<std::io::Result<Vec<_>>>()?;
    entradas.sort_by_key(|e| e.file_name());
    for entrada in entradas {
        let archivo = entrada.path();
        // Sin seguir enlaces: a carpetas podrían formar un ciclo, y a archivos meter lo de fuera
        // del vault.
        let tipo = entrada.file_type()?;
        if tipo.is_dir() {
            let nombre = entrada.file_name().to_string_lossy().into_owned();
            if !nombre.starts_with('.') {
                ruta.push(nombre);
                recorrer(&archivo, ruta, lectura)?;
                ruta.pop();
            }
        } else if tipo.is_file() {
            leer_archivo(&archivo, ruta, lectura)?;
        }
    }
    Ok(())
}

/// Archivos sueltos, en el destino; de una carpeta, su árbol con ella incluida.
fn leer_obsidian(elegidos: &[PathBuf]) -> std::io::Result<Lectura> {
    let mut lectura = Lectura::default();
    for elegido in elegidos {
        if elegido.is_dir() {
            let mut ruta: Vec<String> = elegido
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .into_iter()
                .collect();
            recorrer(elegido, &mut ruta, &mut lectura)?;
        } else {
            leer_archivo(elegido, &[], &mut lectura)?;
        }
    }
    Ok(lectura)
}

struct ImportarView {
    notas: WeakEntity<NotasView>,
    proyecto_id: Option<i64>,
    carpeta_id: Option<i64>,
    destino: String,
    lectura: Lectura,
    leyendo: bool,
    progreso: Option<String>,
    /// Notas y carpetas que ya confirmó el servidor: al reintentar no se vuelven a enviar.
    hechas: (usize, u64),
}

impl ImportarView {
    fn elegir(&mut self, carpetas: bool, window: &mut Window, cx: &mut Context<Self>) {
        if self.leyendo || self.progreso.is_some() {
            return;
        }
        let seleccion = cx.prompt_for_paths(PathPromptOptions {
            files: !carpetas,
            directories: carpetas,
            multiple: !carpetas,
            prompt: Some("Importar de Obsidian".into()),
        });
        cx.spawn_in(window, async move |this, cx| {
            let elegidos = match seleccion.await {
                Ok(Ok(Some(elegidos))) => elegidos,
                Ok(Ok(None)) => return,
                Ok(Err(error)) => return avisar_selector(error.to_string(), cx),
                Err(error) => return avisar_selector(error.to_string(), cx),
            };
            // Con el selector abierto pudo empezar una importación: su lista no puede cambiar.
            let libre = this.update(cx, |this, cx| {
                let libre = !this.leyendo && this.progreso.is_none();
                this.leyendo |= libre;
                cx.notify();
                libre
            });
            if !matches!(libre, Ok(true)) {
                return;
            }
            let lectura = cx
                .background_spawn(async move { leer_obsidian(&elegidos) })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.leyendo = false;
                match lectura {
                    Ok(lectura) => {
                        this.lectura = lectura;
                        this.hechas = (0, 0);
                    }
                    Err(e) => window.push_notification(
                        Notification::error(format!("No se pudieron leer los archivos: {e}")),
                        cx,
                    ),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Envía los lotes en orden: cada uno reutiliza las carpetas que creó el anterior. Sigue
    /// aunque se cierre el diálogo.
    fn importar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.leyendo || self.progreso.is_some() || self.lectura.notas.is_empty() {
            return;
        }
        let notas = self.lectura.notas.clone();
        let total = notas.len();
        let (mut importadas, mut carpetas) = self.hechas;
        let (proyecto_id, carpeta_id) = (self.proyecto_id, self.carpeta_id);
        let vista = self.notas.clone();
        let api = crate::api(cx);
        self.progreso = Some("Importando…".into());
        cx.notify();
        cx.spawn_in(window, async move |this, cx| {
            let lotes = total.div_ceil(LOTE);
            let mut error = None;
            for (i, lote) in notas.chunks(LOTE).enumerate() {
                this.update(cx, |this, cx| {
                    this.progreso = Some(format!("Importando lote {} de {lotes}…", i + 1));
                    cx.notify();
                })
                .ok();
                let mut cuerpo = json!({ "notas": lote });
                if let Some(id) = proyecto_id {
                    cuerpo["proyectoId"] = json!(id);
                }
                if let Some(id) = carpeta_id {
                    cuerpo["carpetaId"] = json!(id);
                }
                let api = api.clone();
                let r = cx
                    .background_spawn(async move {
                        // La carpeta de destino puede estar aún en la cola.
                        if api.pendientes() > 0 {
                            api.sincronizar()?;
                        }
                        api.post::<Resultado>("/notas/importar", cuerpo)
                    })
                    .await;
                match r {
                    Ok(r) => {
                        importadas += lote.len();
                        carpetas += r.carpetas;
                        // Lo confirmado sale de la lista: un reintento sigue donde se quedó.
                        this.update(cx, |this, _| {
                            this.lectura.notas.drain(..lote.len());
                            this.hechas = (importadas, carpetas);
                        })
                        .ok();
                    }
                    Err(e) => {
                        error = Some(e.mensaje);
                        break;
                    }
                }
            }
            cx.update(|window, cx| {
                let abierto = this.upgrade();
                match error {
                    None => {
                        window.push_notification(
                            Notification::success(format!(
                                "{importadas} notas y {carpetas} carpetas importadas"
                            )),
                            cx,
                        );
                        if abierto.is_some() {
                            window.close_dialog(cx);
                        }
                    }
                    // Los lotes anteriores ya quedaron guardados.
                    Some(e) => {
                        let e = if importadas > 0 {
                            format!(
                                "{e}. Ya se importaron {importadas} notas; «Importar» envía \
                                 solo las que faltan."
                            )
                        } else {
                            e
                        };
                        window.push_notification(Notification::error(e), cx);
                        if let Some(dialogo) = abierto {
                            dialogo.update(cx, |d, cx| {
                                d.progreso = None;
                                cx.notify();
                            });
                        }
                    }
                }
                vista.update(cx, |v, cx| v.cargar(window, cx)).ok();
            })
            .ok();
        })
        .detach();
    }
}

fn avisar_selector(error: String, cx: &mut AsyncWindowContext) {
    cx.update(|window, cx| {
        window.push_notification(
            Notification::error(format!("No se pudo abrir el selector: {error}")),
            cx,
        )
    })
    .ok();
}

impl Render for ImportarView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let ocupado = self.leyendo || self.progreso.is_some();
        let omitidas = |motivo: &str, nombres: &[String], cx: &App| {
            (!nombres.is_empty()).then(|| {
                div()
                    .text_sm()
                    .text_color(cx.theme().warning)
                    .child(format!("Se omiten por {motivo}: {}", nombres.join(", ")))
            })
        };
        let listas = self.lectura.notas.len();
        v_flex()
            .gap_4()
            .child(
                div()
                    .text_sm()
                    .text_color(cx.theme().muted_foreground)
                    .child(format!(
                        "Las notas se crean en «{}» con sus subcarpetas. Los [[wikilinks]] se \
                         conservan.",
                        self.destino
                    )),
            )
            .child(
                h_flex()
                    .gap_2()
                    .child(
                        Button::new("importar-archivos")
                            .outline()
                            .icon(IconName::FileText)
                            .label("Archivos .md")
                            .disabled(ocupado)
                            .on_click(cx.listener(|this, _, w, cx| this.elegir(false, w, cx))),
                    )
                    .child(
                        Button::new("importar-carpeta")
                            .outline()
                            .icon(IconName::FolderOpen)
                            .label("Carpeta o vault")
                            .disabled(ocupado)
                            .on_click(cx.listener(|this, _, w, cx| this.elegir(true, w, cx))),
                    ),
            )
            .when(listas > 0, |d| {
                d.child(
                    div()
                        .text_sm()
                        .child(format!("{listas} notas listas para importar.")),
                )
            })
            .children(omitidas(
                "superar 100 000 caracteres",
                &self.lectura.largas,
                cx,
            ))
            .children(omitidas(
                "tener más de 20 carpetas anidadas",
                &self.lectura.hondas,
                cx,
            ))
            .child(
                h_flex()
                    .justify_end()
                    .gap_3()
                    .when_some(self.progreso.clone(), |d, texto| {
                        d.child(
                            div()
                                .text_sm()
                                .text_color(cx.theme().muted_foreground)
                                .child(texto),
                        )
                    })
                    .child(
                        Button::new("importar-notas")
                            .primary()
                            .label("Importar")
                            .loading(ocupado)
                            .disabled(ocupado || listas == 0)
                            .on_click(cx.listener(|this, _, w, cx| this.importar(w, cx))),
                    ),
            )
    }
}

impl NotasView {
    pub(super) fn abrir_importar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let carpeta = self
            .filtro_carpeta
            .and_then(|id| self.carpetas.iter().find(|c| c.id == id));
        let vista = ImportarView {
            notas: cx.entity().downgrade(),
            proyecto_id: self.ambito.proyecto_id(),
            carpeta_id: carpeta.map(|c| c.id),
            destino: carpeta.map_or_else(|| "la raíz".into(), |c| c.nombre.clone()),
            lectura: Lectura::default(),
            leyendo: false,
            progreso: None,
            hechas: (0, 0),
        };
        let vista = cx.new(|_| vista);
        window.open_dialog(cx, move |dialog, _, _| {
            dialog
                .title("Importar de Obsidian")
                .w(px(520.))
                .child(vista.clone())
        });
    }
}

#[cfg(test)]
mod tests {
    use super::{MAX_CONTENIDO, NotaImportada, leer_obsidian, recortar};

    #[test]
    fn recortar_cuenta_en_utf16_y_no_parte_caracteres() {
        assert_eq!(recortar("abc", 5), "abc");
        assert_eq!(recortar("ab cd", 3), "ab");
        assert_eq!(recortar("a😀b", 2), "a");
        assert_eq!(recortar("a😀b", 3), "a😀");
    }

    #[test]
    fn lee_un_vault_con_su_arbol_y_salta_lo_oculto() {
        let raiz = std::env::temp_dir().join(format!("cosmoflow-importar-{}", std::process::id()));
        let vault = raiz.join("Vault");
        for carpeta in ["Ideas", ".obsidian", ".trash"] {
            std::fs::create_dir_all(vault.join(carpeta)).unwrap();
        }
        for (ruta, contenido) in [
            ("Inicio.md", "\u{feff}Ver [[App]]"),
            ("Ideas/App.MD", "---\ntags: a\n---"),
            ("Ideas/foto.png", "x"),
            (".obsidian/nota.md", "x"),
            (".trash/borrada.md", "x"),
        ] {
            std::fs::write(vault.join(ruta), contenido).unwrap();
        }
        std::fs::write(vault.join("larga.md"), "a".repeat(MAX_CONTENIDO + 1)).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(vault.join("Inicio.md"), vault.join("enlace.md")).unwrap();

        let lectura = leer_obsidian(std::slice::from_ref(&vault)).unwrap();
        let nota = |carpeta: &[&str], titulo: &str, contenido: &str| NotaImportada {
            carpeta: carpeta.iter().map(|c| c.to_string()).collect(),
            titulo: titulo.into(),
            contenido: contenido.into(),
        };
        assert_eq!(
            lectura.notas,
            [
                nota(&["Vault", "Ideas"], "App", "---\ntags: a\n---"),
                nota(&["Vault"], "Inicio", "Ver [[App]]"),
            ]
        );
        assert_eq!(lectura.largas, ["larga.md"]);

        let suelta = leer_obsidian(&[vault.join("Inicio.md")]).unwrap();
        assert_eq!(suelta.notas, [nota(&[], "Inicio", "Ver [[App]]")]);
        std::fs::remove_dir_all(raiz).unwrap();
    }
}
