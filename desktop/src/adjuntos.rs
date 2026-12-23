//! Lista, subida y descarga de archivos adjuntos de una tarea o nota (`ArchivosAdjuntos` en la
//! web).

use std::path::Path;

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    alert::Alert,
    button::{Button, ButtonVariants as _},
    notification::Notification,
    spinner::Spinner,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;

use crate::eventos::{Recurso, al_cambiar};
use crate::modelos::ArchivoAdjunto;

/// De quién son los archivos.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Destino {
    Tarea(i64),
    Nota(i64),
}

impl Destino {
    fn id(self) -> i64 {
        match self {
            Self::Tarea(id) | Self::Nota(id) => id,
        }
    }

    fn nombre(self) -> &'static str {
        match self {
            Self::Tarea(_) => "tarea",
            Self::Nota(_) => "nota",
        }
    }

    /// Aviso en vivo que lo refresca.
    fn recurso(self) -> Recurso {
        match self {
            Self::Tarea(_) => Recurso::Tareas,
            Self::Nota(_) => Recurso::Notas,
        }
    }

    fn ruta(self) -> String {
        format!("/{}s/{}/archivos", self.nombre(), self.id())
    }
}

pub struct Adjuntos {
    destino: Destino,
    /// Sin ella solo se listan y descargan.
    editable: bool,
    archivos: Vec<ArchivoAdjunto>,
    cargando: bool,
    subiendo: bool,
    eliminando: Option<i64>,
    error: Option<SharedString>,
    _cambios: Subscription,
}

impl Adjuntos {
    fn new(destino: Destino, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let mut vista = Self {
            destino,
            editable: true,
            archivos: vec![],
            cargando: destino.id() >= 0,
            subiendo: false,
            eliminando: None,
            error: None,
            _cambios: al_cambiar(destino.recurso(), window, cx, |this, _, cx| {
                this.refrescar(cx)
            }),
        };
        vista.cargar(cx);
        vista
    }

    /// Reutiliza la sección mientras permanezca seleccionado el mismo destino.
    pub fn para<V>(
        ranura: &mut Option<Entity<Self>>,
        destino: Destino,
        editable: bool,
        window: &mut Window,
        cx: &mut Context<V>,
    ) -> Entity<Self> {
        let vista = match ranura {
            Some(vista) if vista.read(cx).destino == destino => vista.clone(),
            _ => ranura
                .insert(cx.new(|cx| Self::new(destino, window, cx)))
                .clone(),
        };
        if vista.read(cx).editable != editable {
            vista.update(cx, |v, cx| {
                v.editable = editable;
                cx.notify();
            });
        }
        vista
    }

    pub fn cargar(&mut self, cx: &mut Context<Self>) {
        if self.destino.id() < 0 {
            return;
        }
        self.cargando = true;
        self.error = None;
        self.pedir(cx);
    }

    fn refrescar(&mut self, cx: &mut Context<Self>) {
        if !self.cargando && !self.subiendo && self.eliminando.is_none() {
            self.pedir(cx);
        }
    }

    fn pedir(&mut self, cx: &mut Context<Self>) {
        if self.destino.id() < 0 {
            return;
        }
        let silenciosa = !self.cargando;
        let ruta = self.destino.ruta();
        let api = crate::api(cx);
        cx.notify();
        cx.spawn(async move |this, cx| {
            let respuesta = cx
                .background_spawn(async move { api.get::<Vec<ArchivoAdjunto>>(&ruta) })
                .await;
            this.update(cx, |this, cx| {
                this.cargando = false;
                match respuesta {
                    Ok(archivos) => {
                        this.error = None;
                        this.archivos = archivos;
                    }
                    Err(error) if !silenciosa => this.error = Some(error.mensaje.into()),
                    Err(_) => {}
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn elegir_archivos(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.subiendo || !self.editable || self.destino.id() < 0 {
            return;
        }
        let seleccion = cx.prompt_for_paths(PathPromptOptions {
            files: true,
            directories: false,
            multiple: true,
            prompt: Some("Selecciona archivos para adjuntar".into()),
        });
        let ruta = self.destino.ruta();
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let seleccion = seleccion.await;
            let paths = match seleccion {
                Ok(Ok(Some(paths))) if !paths.is_empty() => paths,
                Ok(Ok(_)) => return,
                Ok(Err(error)) => {
                    this.update_in(cx, |_, window, cx| {
                        window.push_notification(Notification::error(error.to_string()), cx)
                    })
                    .ok();
                    return;
                }
                Err(error) => {
                    this.update_in(cx, |_, window, cx| {
                        window.push_notification(Notification::error(error.to_string()), cx)
                    })
                    .ok();
                    return;
                }
            };
            this.update(cx, |this, cx| {
                this.subiendo = true;
                this.error = None;
                cx.notify();
            })
            .ok();
            let fallos = cx
                .background_spawn(async move {
                    let mut fallos = Vec::new();
                    for path in paths {
                        if let Err(error) = api.subir_archivo::<ArchivoAdjunto>(&ruta, &path) {
                            let nombre = path
                                .file_name()
                                .and_then(|nombre| nombre.to_str())
                                .unwrap_or("Archivo");
                            fallos.push((nombre.to_string(), error.mensaje));
                        }
                    }
                    fallos
                })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.subiendo = false;
                for (nombre, error) in fallos {
                    window.push_notification(Notification::error(format!("{nombre}: {error}")), cx);
                }
                this.cargar(cx);
            })
            .ok();
        })
        .detach();
    }

    fn descargar(&self, archivo: &ArchivoAdjunto, window: &mut Window, cx: &mut Context<Self>) {
        let ruta = ruta_archivo(&archivo.url);
        let nombre = archivo.nombre.clone();
        let destino = cx.prompt_for_new_path(Path::new("."), Some(&nombre));
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let path = match destino.await {
                Ok(Ok(Some(path))) => path,
                Ok(Ok(None)) => return,
                Ok(Err(error)) => {
                    this.update_in(cx, |_, window, cx| {
                        window.push_notification(
                            Notification::error(format!(
                                "No se pudo abrir el selector de destino: {error}"
                            )),
                            cx,
                        )
                    })
                    .ok();
                    return;
                }
                Err(error) => {
                    this.update_in(cx, |_, window, cx| {
                        window.push_notification(
                            Notification::error(format!(
                                "No se pudo abrir el selector de destino: {error}"
                            )),
                            cx,
                        )
                    })
                    .ok();
                    return;
                }
            };
            let resultado = cx
                .background_spawn(async move {
                    let bytes = api.descargar_archivo(&ruta)?;
                    std::fs::write(&path, bytes).map_err(|error| crate::api::ErrorApi {
                        estado: None,
                        mensaje: error.to_string(),
                    })
                })
                .await;
            this.update_in(cx, |_, window, cx| match resultado {
                Ok(()) => window
                    .push_notification(Notification::success(format!("{nombre} guardado.")), cx),
                Err(error) => {
                    window.push_notification(Notification::error(format!("{nombre}: {error}")), cx)
                }
            })
            .ok();
        })
        .detach();
    }

    fn eliminar(
        &mut self,
        archivo_id: i64,
        nombre: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.eliminando.is_some() {
            return;
        }
        self.eliminando = Some(archivo_id);
        cx.notify();
        let api = crate::api(cx);
        let ruta = format!("{}/{archivo_id}", self.destino.ruta());
        cx.spawn_in(window, async move |this, cx| {
            let resultado = cx.background_spawn(async move { api.delete(&ruta) }).await;
            this.update_in(cx, |this, window, cx| match resultado {
                Ok(()) => {
                    this.eliminando = None;
                    this.cargar(cx);
                }
                Err(error) => {
                    this.eliminando = None;
                    window.push_notification(Notification::error(format!("{nombre}: {error}")), cx)
                }
            })
            .ok();
        })
        .detach();
    }

    fn confirmar_eliminar(
        &mut self,
        archivo: &ArchivoAdjunto,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let archivo_id = archivo.id;
        let nombre = archivo.nombre.clone();
        let vista = cx.entity().downgrade();
        let destino = self.destino.nombre();
        window.open_alert_dialog(cx, move |dialog, _, _| {
            let vista = vista.clone();
            let nombre_confirmacion = nombre.clone();
            let nombre_accion = nombre.clone();
            dialog
                .title("¿Quitar el archivo?")
                .child(format!(
                    "«{nombre_confirmacion}» se borrará para todos los que ven esta {destino}."
                ))
                .button_props(
                    dialog::DialogButtonProps::default()
                        .ok_text("Quitar")
                        .ok_variant(button::ButtonVariant::Danger)
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    vista
                        .update(cx, |vista, cx| {
                            vista.eliminar(archivo_id, nombre_accion.clone(), window, cx)
                        })
                        .ok();
                    true
                })
        });
    }
}

impl Render for Adjuntos {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let id = self.destino.id();
        let editable = self.editable;
        if id < 0 {
            return Alert::info(
                "adjuntos-offline",
                format!(
                    "Los archivos estarán disponibles cuando la {} se sincronice.",
                    self.destino.nombre()
                ),
            )
            .into_any_element();
        }

        v_flex()
            .gap_2()
            .pt_2()
            .border_t_1()
            .border_color(cx.theme().border)
            .child(
                h_flex()
                    .gap_2()
                    .child(Icon::new(IconName::Paperclip).size_4())
                    .child(
                        div()
                            .flex_1()
                            .font_medium()
                            .child(format!("Archivos adjuntos ({})", self.archivos.len())),
                    )
                    .when(editable, |fila| {
                        fila.child(
                            Button::new(("subir-adjunto", id as u64))
                                .icon(IconName::Upload)
                                .small()
                                .label(if self.subiendo {
                                    "Subiendo…"
                                } else {
                                    "Subir"
                                })
                                .loading(self.subiendo)
                                .on_click(cx.listener(|this, _, window, cx| {
                                    this.elegir_archivos(window, cx)
                                })),
                        )
                    }),
            )
            .when_some(self.error.clone(), |d, error| {
                d.child(
                    v_flex()
                        .gap_2()
                        .child(Alert::error("error-adjuntos", error))
                        .child(
                            Button::new(("reintentar-adjuntos", id as u64))
                                .ghost()
                                .small()
                                .label("Reintentar")
                                .on_click(cx.listener(|this, _, _, cx| this.cargar(cx))),
                        ),
                )
            })
            .when(self.cargando, |d| d.child(Spinner::new()))
            .when(
                !self.cargando && self.error.is_none() && self.archivos.is_empty(),
                |d| {
                    d.child(
                        div()
                            .text_sm()
                            .text_color(cx.theme().muted_foreground)
                            .child("Sin archivos adjuntos."),
                    )
                },
            )
            .children(self.archivos.iter().map(|archivo| {
                let archivo = archivo.clone();
                h_flex()
                    .id(("archivo-adjunto", archivo.id as u64))
                    .gap_2()
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .child(div().text_sm().truncate().child(archivo.nombre.clone()))
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(cx.theme().muted_foreground)
                                    .child(format!(
                                        "{} · {} · {}",
                                        tamano(archivo.bytes),
                                        archivo.autor.nombre,
                                        crate::conversacion_tarea::fecha_local(&archivo.created_at)
                                    )),
                            ),
                    )
                    .child(
                        h_flex()
                            .gap_1()
                            .child(
                                Button::new(("descargar-adjunto", archivo.id as u64))
                                    .icon(IconName::Download)
                                    .ghost()
                                    .small()
                                    .tooltip(format!("Descargar {}", archivo.nombre))
                                    .on_click(cx.listener({
                                        let archivo = archivo.clone();
                                        move |this, _, window, cx| {
                                            this.descargar(&archivo, window, cx)
                                        }
                                    })),
                            )
                            .when(editable, |fila| {
                                fila.child(
                                    Button::new(("eliminar-adjunto", archivo.id as u64))
                                        .icon(IconName::Trash)
                                        .ghost()
                                        .small()
                                        .disabled(self.eliminando.is_some())
                                        .loading(self.eliminando == Some(archivo.id))
                                        .tooltip(format!("Quitar {}", archivo.nombre))
                                        .on_click(cx.listener(move |this, _, window, cx| {
                                            this.confirmar_eliminar(&archivo, window, cx)
                                        })),
                                )
                            }),
                    )
            }))
            .into_any_element()
    }
}

fn ruta_archivo(url: &str) -> String {
    url.strip_prefix("/api").unwrap_or(url).to_string()
}

fn tamano(bytes: usize) -> String {
    if bytes < 1024 {
        format!("{bytes} B")
    } else if bytes < 1024 * 1024 {
        format!("{} KB", (bytes as f64 / 1024.0).round() as usize)
    } else {
        format!("{:.1} MB", bytes as f64 / 1024.0 / 1024.0)
    }
}

#[cfg(test)]
mod tests {
    use super::{Destino, ruta_archivo, tamano};

    #[test]
    fn convierte_url_api_a_ruta_relativa() {
        assert_eq!(
            ruta_archivo("/api/tareas/42/archivos/31"),
            "/tareas/42/archivos/31"
        );
        assert_eq!(
            ruta_archivo("/tareas/42/archivos/31"),
            "/tareas/42/archivos/31"
        );
    }

    #[test]
    fn la_ruta_depende_del_destino() {
        assert_eq!(Destino::Tarea(4).ruta(), "/tareas/4/archivos");
        assert_eq!(Destino::Nota(7).ruta(), "/notas/7/archivos");
    }

    #[test]
    fn muestra_tamanos_en_unidades_legibles() {
        assert_eq!(tamano(80), "80 B");
        assert_eq!(tamano(1536), "2 KB");
        assert_eq!(tamano(1_572_864), "1.5 MB");
    }
}
