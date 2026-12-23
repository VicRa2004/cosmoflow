//! Historial de versiones de una nota, como `HistorialNotaDialog` de la web: elegir una versión,
//! verla y restaurarla. Necesita conexión.

use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    alert::Alert,
    button::{Button, ButtonVariants as _},
    notification::Notification,
    spinner::Spinner,
    text::TextView,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde_json::json;

use super::NotasView;
use crate::conversacion_tarea::fecha_local;
use crate::modelos::{Nota, VersionNota};

pub struct HistorialView {
    nota_id: i64,
    restaurable: bool,
    notas: WeakEntity<NotasView>,
    versiones: Vec<VersionNota>,
    cargando: bool,
    error: Option<SharedString>,
    elegida: Option<i64>,
    /// La elegida, ya con su contenido.
    version: Option<VersionNota>,
    error_version: Option<SharedString>,
    restaurando: bool,
}

pub fn abrir(
    nota_id: i64,
    restaurable: bool,
    notas: WeakEntity<NotasView>,
    window: &mut Window,
    cx: &mut App,
) {
    let vista = cx.new(|cx| {
        let mut v = HistorialView {
            nota_id,
            restaurable,
            notas,
            versiones: vec![],
            cargando: true,
            error: None,
            elegida: None,
            version: None,
            error_version: None,
            restaurando: false,
        };
        v.cargar(cx);
        v
    });
    window.open_dialog(cx, move |dialog, _, _| {
        dialog.title("Historial").w(px(880.)).child(vista.clone())
    });
}

impl HistorialView {
    fn cargar(&mut self, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        let ruta = format!("/notas/{}/versiones", self.nota_id);
        cx.spawn(async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.get::<Vec<VersionNota>>(&ruta) })
                .await;
            this.update(cx, |this, cx| {
                this.cargando = false;
                match r {
                    Ok(v) => this.versiones = v,
                    Err(e) => this.error = Some(e.mensaje.into()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn elegir(&mut self, id: i64, cx: &mut Context<Self>) {
        if self.restaurando {
            return;
        }
        self.elegida = Some(id);
        self.version = None;
        self.error_version = None;
        cx.notify();
        let api = crate::api(cx);
        let ruta = format!("/notas/{}/versiones/{id}", self.nota_id);
        cx.spawn(async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.get::<VersionNota>(&ruta) })
                .await;
            this.update(cx, |this, cx| {
                // Se eligió otra mientras llegaba.
                if this.elegida != Some(id) {
                    return;
                }
                match r {
                    Ok(v) => this.version = Some(v),
                    Err(e) => this.error_version = Some(e.mensaje.into()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn restaurar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        if self.restaurando {
            return;
        }
        self.restaurando = true;
        cx.notify();
        let api = crate::api(cx);
        let ruta = format!("/notas/{}/versiones/{id}/restaurar", self.nota_id);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    // Un cambio en cola se enviaría después y pisaría lo restaurado.
                    if api.pendientes() > 0 {
                        api.sincronizar()?;
                    }
                    api.post::<Nota>(&ruta, json!({}))
                })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.restaurando = false;
                match r {
                    Ok(nota) => {
                        this.notas.update(cx, |v, cx| v.aplicar_nota(nota, cx)).ok();
                        window.close_dialog(cx);
                        window.push_notification(Notification::success("Versión restaurada."), cx);
                    }
                    Err(e) => window.push_notification(
                        Notification::error(format!("No se pudo restaurar la versión: {e}")),
                        cx,
                    ),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn fila(&self, v: &VersionNota, cx: &mut Context<Self>) -> impl IntoElement {
        let id = v.id;
        Button::new(("version", id as u64))
            .ghost()
            .selected(self.elegida == Some(id))
            .w_full()
            .h_auto()
            .py_1p5()
            .child(
                v_flex()
                    .w_full()
                    .min_w_0()
                    .items_start()
                    .child(div().text_sm().child(fecha_local(&v.editada_en)))
                    .child(
                        div()
                            .w_full()
                            .truncate()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .child(v.titulo.clone()),
                    ),
            )
            .on_click(cx.listener(move |this, _, _, cx| this.elegir(id, cx)))
    }

    fn detalle(&self, cx: &mut Context<Self>) -> AnyElement {
        let atenuado = |texto: &'static str, cx: &App| {
            div()
                .text_sm()
                .text_color(cx.theme().muted_foreground)
                .child(texto)
                .into_any_element()
        };
        if let Some(e) = &self.error_version {
            return Alert::error("error-version", e.clone()).into_any_element();
        }
        let Some(v) = &self.version else {
            return if self.elegida.is_some() {
                Spinner::new().into_any_element()
            } else {
                atenuado("Elige una versión para verla.", cx)
            };
        };
        let id = v.id;
        v_flex()
            .size_full()
            .gap_3()
            .child(
                h_flex()
                    .gap_2()
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .truncate()
                            .font_medium()
                            .child(v.titulo.clone()),
                    )
                    .when(self.restaurable, |fila| {
                        fila.child(
                            Button::new("restaurar-version")
                                .primary()
                                .small()
                                .label("Restaurar")
                                .loading(self.restaurando)
                                .disabled(self.restaurando)
                                .on_click(
                                    cx.listener(move |this, _, w, cx| this.restaurar(id, w, cx)),
                                ),
                        )
                    }),
            )
            .child(
                div()
                    .id("contenido-version")
                    .flex_1()
                    .min_h_0()
                    .overflow_y_scroll()
                    .child(if v.contenido.trim().is_empty() {
                        atenuado("Sin contenido.", cx)
                    } else {
                        TextView::markdown(("version-nota", id as u64), v.contenido.clone())
                            .selectable(true)
                            .into_any_element()
                    }),
            )
            .into_any_element()
    }
}

impl Render for HistorialView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let filas: Vec<_> = self
            .versiones
            .iter()
            .map(|v| self.fila(v, cx).into_any_element())
            .collect();
        v_flex()
            .gap_3()
            .child(
                div()
                    .text_sm()
                    .text_color(cx.theme().muted_foreground)
                    .child(
                        "Se guarda una versión al editar el título o el contenido, como mucho \
                         cada 10 minutos (hasta 50).",
                    ),
            )
            .map(|d| {
                if let Some(e) = &self.error {
                    d.child(Alert::error("error-historial", e.clone()))
                } else if self.cargando {
                    d.child(div().py_8().flex().justify_center().child(Spinner::new()))
                } else if filas.is_empty() {
                    d.child(
                        div()
                            .py_8()
                            .text_center()
                            .text_sm()
                            .text_color(cx.theme().muted_foreground)
                            .child(
                                "Sin versiones anteriores. Aparecerán aquí cuando edites la nota.",
                            ),
                    )
                } else {
                    d.child(
                        h_flex()
                            .h(rems(26.))
                            .items_start()
                            .gap_4()
                            .child(
                                v_flex()
                                    .id("versiones")
                                    .w(rems(14.))
                                    .h_full()
                                    .flex_shrink_0()
                                    .overflow_y_scroll()
                                    .gap_1()
                                    .children(filas),
                            )
                            .child(
                                div()
                                    .flex_1()
                                    .min_w_0()
                                    .h_full()
                                    .pl_4()
                                    .border_l_1()
                                    .border_color(cx.theme().border)
                                    .child(self.detalle(cx)),
                            ),
                    )
                }
            })
    }
}
