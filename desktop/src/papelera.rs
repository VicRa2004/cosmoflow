//! Papelera: tareas, notas y recordatorios borrados; restaurar o borrar del todo (se purgan a los 30 días).

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    alert::Alert,
    button::{Button, ButtonVariant, ButtonVariants as _},
    dialog::DialogButtonProps,
    notification::Notification,
    spinner::Spinner,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;

use crate::modelos::{ElementoPapelera, Pagina};

#[derive(Clone, Copy, PartialEq, Eq)]
enum Tipo {
    Tareas,
    Notas,
    Recordatorios,
}

impl Tipo {
    const TODOS: [Self; 3] = [Self::Tareas, Self::Notas, Self::Recordatorios];

    /// Segmento de la ruta: `/<ruta>/papelera`.
    fn ruta(self) -> &'static str {
        match self {
            Self::Tareas => "tareas",
            Self::Notas => "notas",
            Self::Recordatorios => "recordatorios",
        }
    }

    fn titulo(self) -> &'static str {
        match self {
            Self::Tareas => "Tareas",
            Self::Notas => "Notas",
            Self::Recordatorios => "Recordatorios",
        }
    }

    fn icono(self) -> IconName {
        match self {
            Self::Tareas => IconName::ListTodo,
            Self::Notas => IconName::StickyNote,
            Self::Recordatorios => IconName::AlarmClock,
        }
    }

    /// «la tarea», «la nota», «el recordatorio».
    fn con_articulo(self) -> &'static str {
        match self {
            Self::Tareas => "la tarea",
            Self::Notas => "la nota",
            Self::Recordatorios => "el recordatorio",
        }
    }
}

pub struct PapeleraView {
    /// Elementos por tipo, en el orden de `Tipo::TODOS`.
    listas: [Vec<ElementoPapelera>; 3],
    cargando: bool,
    error: Option<SharedString>,
    revision: u64,
}

impl PapeleraView {
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let mut vista = Self {
            listas: Default::default(),
            cargando: false,
            error: None,
            revision: 0,
        };
        vista.cargar(window, cx);
        vista
    }

    pub fn cargar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.revision += 1;
        let revision = self.revision;
        self.cargando = true;
        self.error = None;
        cx.notify();

        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            // shortcut: solo los 100 más recientes de cada tipo, sin paginar; paginar si alguien llega a más.
            let r = cx
                .background_spawn(async move {
                    let mut listas: [Vec<ElementoPapelera>; 3] = Default::default();
                    for (i, tipo) in Tipo::TODOS.iter().enumerate() {
                        let ruta = format!("/{}/papelera?limite=100", tipo.ruta());
                        listas[i] = api.get::<Pagina<ElementoPapelera>>(&ruta)?.datos;
                    }
                    Ok::<_, crate::api::ErrorApi>(listas)
                })
                .await;
            this.update(cx, |this, cx| {
                if this.revision != revision {
                    return;
                }
                this.cargando = false;
                match r {
                    Ok(listas) => this.listas = listas,
                    Err(e) => this.error = Some(e.mensaje.into()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn quitar(&mut self, tipo: Tipo, id: i64) {
        let i = Tipo::TODOS.iter().position(|t| *t == tipo).unwrap_or(0);
        self.listas[i].retain(|e| e.id != id);
    }

    fn restaurar(&mut self, tipo: Tipo, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        let ruta = format!("/{}/papelera/{id}/restaurar", tipo.ruta());
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.post_vacio(&ruta) })
                .await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(()) => {
                        this.quitar(tipo, id);
                        window.push_notification(Notification::success("Restaurado."), cx);
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn confirmar_borrar(
        &mut self,
        tipo: Tipo,
        elemento: ElementoPapelera,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        window.open_alert_dialog(cx, move |dialog, _, _| {
            let vista = vista.clone();
            let id = elemento.id;
            dialog
                .title(format!("¿Borrar {} definitivamente?", tipo.con_articulo()))
                .child(format!(
                    "«{}» se borrará para siempre y no se podrá recuperar.",
                    elemento.titulo
                ))
                .button_props(
                    DialogButtonProps::default()
                        .ok_text("Borrar definitivamente")
                        .ok_variant(ButtonVariant::Danger)
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    vista
                        .update(cx, |v, cx| v.borrar(tipo, id, window, cx))
                        .ok();
                    true
                })
        });
    }

    fn borrar(&mut self, tipo: Tipo, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        let ruta = format!("/{}/papelera/{id}", tipo.ruta());
        cx.spawn_in(window, async move |this, cx| {
            let r = cx.background_spawn(async move { api.delete(&ruta) }).await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(()) => {
                        this.quitar(tipo, id);
                        window.push_notification(Notification::success("Borrado."), cx);
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn seccion(&self, tipo: Tipo, lista: &[ElementoPapelera], cx: &mut Context<Self>) -> Div {
        v_flex()
            .gap_2()
            .child(
                h_flex()
                    .gap_2()
                    .text_sm()
                    .font_medium()
                    .text_color(cx.theme().muted_foreground)
                    .child(Icon::new(tipo.icono()).small())
                    .child(tipo.titulo())
                    .child(div().text_xs().child(lista.len().to_string())),
            )
            .when(lista.is_empty(), |d| {
                d.child(
                    div()
                        .px_4()
                        .py_3()
                        .text_xs()
                        .text_color(cx.theme().muted_foreground)
                        .rounded(cx.theme().radius)
                        .border_1()
                        .border_color(cx.theme().border.opacity(0.6))
                        .child(format!(
                            "No hay {} en la papelera.",
                            tipo.titulo().to_lowercase()
                        )),
                )
            })
            .children(lista.iter().map(|e| {
                let id = e.id;
                let elemento = e.clone();
                h_flex()
                    .id((tipo.ruta(), id as u64))
                    .gap_3()
                    .px_4()
                    .py_2()
                    .rounded(cx.theme().radius)
                    .border_1()
                    .border_color(cx.theme().border.opacity(0.6))
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .truncate()
                            .text_sm()
                            .child(e.titulo.clone()),
                    )
                    .child(
                        Button::new(("restaurar", id as u64))
                            .ghost()
                            .small()
                            .icon(IconName::RotateCcw)
                            .label("Restaurar")
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.restaurar(tipo, id, window, cx)
                            })),
                    )
                    .child(
                        Button::new(("borrar", id as u64))
                            .ghost()
                            .small()
                            .icon(IconName::Trash)
                            .label("Borrar")
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.confirmar_borrar(tipo, elemento.clone(), window, cx)
                            })),
                    )
            }))
    }
}

impl Render for PapeleraView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let cuerpo: AnyElement = match (&self.error, self.cargando) {
            (Some(e), _) => Alert::error("papelera-error", e.clone()).into_any_element(),
            (None, true) => div()
                .py_12()
                .flex()
                .justify_center()
                .child(Spinner::new())
                .into_any_element(),
            (None, false) => {
                let listas = self.listas.clone();
                v_flex()
                    .gap_6()
                    .children(
                        Tipo::TODOS
                            .iter()
                            .zip(listas.iter())
                            .map(|(tipo, lista)| self.seccion(*tipo, lista, cx)),
                    )
                    .into_any_element()
            }
        };

        v_flex()
            .size_full()
            .child(
                h_flex()
                    .px_6()
                    .py_4()
                    .gap_3()
                    .border_b_1()
                    .border_color(cx.theme().border)
                    .child(
                        v_flex()
                            .flex_1()
                            .min_w_0()
                            .gap_0p5()
                            .child(div().text_lg().font_semibold().child("Papelera"))
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(cx.theme().muted_foreground)
                                    .child("Lo que se elimina queda aquí 30 días antes de borrarse para siempre."),
                            ),
                    )
                    .child(
                        Button::new("recargar-papelera")
                            .ghost()
                            .small()
                            .icon(IconName::RefreshCw)
                            .tooltip("Recargar")
                            .on_click(cx.listener(|this, _, window, cx| this.cargar(window, cx))),
                    ),
            )
            .child(
                div()
                    .id("papelera-lista")
                    .flex_1()
                    .min_h_0()
                    .overflow_y_scroll()
                    .p_6()
                    .child(cuerpo),
            )
    }
}
