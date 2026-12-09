//! Lista, subida y descarga de archivos adjuntos de una tarea.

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

use crate::modelos::ArchivoAdjunto;

pub struct AdjuntosTarea {
    tarea_id: i64,
    archivos: Vec<ArchivoAdjunto>,
    cargando: bool,
    subiendo: bool,
    error: Option<SharedString>,
}

impl AdjuntosTarea {
    fn new(tarea_id: i64, cx: &mut Context<Self>) -> Self {
        let mut vista = Self {
            tarea_id,
            archivos: vec![],
            cargando: tarea_id >= 0,
            subiendo: false,
            error: None,
        };
        vista.cargar(cx);
        vista
    }

    /// Reutiliza la sección mientras permanezca seleccionada la misma tarea.
    pub fn para<V>(
        ranura: &mut Option<Entity<Self>>,
        tarea_id: i64,
        cx: &mut Context<V>,
    ) -> Entity<Self> {
        match ranura {
            Some(vista) if vista.read(cx).tarea_id == tarea_id => vista.clone(),
            _ => ranura.insert(cx.new(|cx| Self::new(tarea_id, cx))).clone(),
        }
    }

    fn cargar(&mut self, cx: &mut Context<Self>) {
        if self.tarea_id < 0 {
            return;
        }
        self.cargando = true;
        self.error = None;
        let id = self.tarea_id;
        let api = crate::api(cx);
        cx.notify();
        cx.spawn(async move |this, cx| {
            let respuesta = cx
                .background_spawn(async move {
                    api.get::<Vec<ArchivoAdjunto>>(&format!("/tareas/{id}/archivos"))
                })
                .await;
            this.update(cx, |this, cx| {
                this.cargando = false;
                match respuesta {
                    Ok(archivos) => this.archivos = archivos,
                    Err(error) => this.error = Some(error.mensaje.into()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn elegir_archivos(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.subiendo || self.tarea_id < 0 {
            return;
        }
        let seleccion = cx.prompt_for_paths(PathPromptOptions {
            files: true,
            directories: false,
            multiple: true,
            prompt: Some("Selecciona archivos para adjuntar".into()),
        });
        self.subiendo = true;
        self.error = None;
        let id = self.tarea_id;
        let api = crate::api(cx);
        cx.notify();
        cx.spawn_in(window, async move |this, cx| {
            let seleccion = seleccion.await;
            let (paths, error_seleccion) = match seleccion {
                Ok(Ok(Some(paths))) => (paths, None),
                Ok(Ok(None)) => (vec![], None),
                Ok(Err(error)) => (vec![], Some(error.to_string())),
                Err(error) => (vec![], Some(error.to_string())),
            };
            let subida = if let Some(error) = error_seleccion {
                Err(crate::api::ErrorApi {
                    estado: None,
                    mensaje: format!("No se pudo abrir el selector de archivos: {error}"),
                })
            } else {
                cx.background_spawn(async move {
                    for path in paths {
                        api.subir_archivo::<ArchivoAdjunto>(
                            &format!("/tareas/{id}/archivos"),
                            &path,
                        )?;
                    }
                    Ok::<(), crate::api::ErrorApi>(())
                })
                .await
            };
            this.update_in(cx, |this, window, cx| {
                this.subiendo = false;
                if let Err(error) = subida {
                    window.push_notification(
                        Notification::error(format!("No se pudo subir el archivo: {}", error)),
                        cx,
                    );
                }
                // Refresca también si una selección se canceló o una subida falló.
                this.cargar(cx);
            })
            .ok();
        })
        .detach();
    }

    fn descargar(&self, archivo: &ArchivoAdjunto, window: &mut Window, cx: &mut Context<Self>) {
        let ruta = archivo.url.trim_start_matches("/api").to_string();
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
                        mensaje: format!("No se pudo guardar el archivo: {error}"),
                    })
                })
                .await;
            if let Err(error) = resultado {
                this.update_in(cx, |_, window, cx| {
                    window.push_notification(
                        Notification::error(format!("No se pudo descargar {nombre}: {error}")),
                        cx,
                    )
                })
                .ok();
            }
        })
        .detach();
    }
}

impl Render for AdjuntosTarea {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        if self.tarea_id < 0 {
            return Alert::info(
                "adjuntos-offline",
                "Los archivos estarán disponibles cuando la tarea se sincronice.",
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
                    .child(
                        Button::new(("subir-adjunto", self.tarea_id as u64))
                            .icon(IconName::Upload)
                            .small()
                            .label(if self.subiendo {
                                "Subiendo…"
                            } else {
                                "Subir"
                            })
                            .loading(self.subiendo)
                            .on_click(
                                cx.listener(|this, _, window, cx| this.elegir_archivos(window, cx)),
                            ),
                    ),
            )
            .when_some(self.error.clone(), |d, error| {
                d.child(
                    v_flex()
                        .gap_2()
                        .child(Alert::error("error-adjuntos", error))
                        .child(
                            Button::new(("reintentar-adjuntos", self.tarea_id as u64))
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
                                        archivo.created_at
                                    )),
                            ),
                    )
                    .child(
                        Button::new(("descargar-adjunto", archivo.id as u64))
                            .icon(IconName::Download)
                            .ghost()
                            .small()
                            .tooltip(format!("Descargar {}", archivo.nombre))
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.descargar(&archivo, window, cx)
                            })),
                    )
            }))
            .into_any_element()
    }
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
    use super::tamano;

    #[test]
    fn muestra_tamanos_en_unidades_legibles() {
        assert_eq!(tamano(80), "80 B");
        assert_eq!(tamano(1536), "2 KB");
        assert_eq!(tamano(1_572_864), "1.5 MB");
    }
}
