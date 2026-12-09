//! Comentarios (con respuestas de un nivel) y actividad de una tarea, como `ComentariosTarea`
//! y `ActividadTarea` de la web. Se muestra bajo el detalle en Pendientes y en Tareas.

use std::collections::HashMap;

use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    alert::Alert,
    button::{Button, ButtonVariants as _},
    input::{Textarea, TextareaState},
    notification::Notification,
    spinner::Spinner,
    tab::TabBar,
    text::TextView,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Comentario {
    id: i64,
    autor_id: i64,
    #[serde(default)]
    autor_nombre: String,
    contenido: String,
    created_at: String,
    padre_id: Option<i64>,
}

#[derive(Deserialize)]
struct PaginaComentarios {
    datos: Vec<Comentario>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Actividad {
    id: i64,
    evento: String,
    #[serde(default)]
    datos: Value,
    actor_id: Option<i64>,
    ocurrido_en: String,
}

#[derive(Deserialize)]
struct PaginaActividad {
    datos: Vec<Actividad>,
    #[serde(default)]
    nombres: HashMap<String, String>,
}

pub struct ConversacionTarea {
    tarea_id: i64,
    yo: Option<i64>,
    pestana: usize,
    comentarios: Vec<Comentario>,
    actividad: Vec<Actividad>,
    nombres: HashMap<String, String>,
    cargando: bool,
    error: Option<SharedString>,
    /// Comentario al que se responde (`padreId`).
    respondiendo: Option<i64>,
    enviando: bool,
    texto: Entity<TextareaState>,
}

impl ConversacionTarea {
    pub fn new(tarea_id: i64, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let texto = cx.new(|cx| {
            TextareaState::new(window, cx)
                .soft_wrap(true)
                .placeholder("Escribe un comentario… (Markdown)")
        });
        let mut vista = Self {
            tarea_id,
            yo: crate::api(cx).usuario().map(|u| u.id),
            pestana: 0,
            comentarios: vec![],
            actividad: vec![],
            nombres: HashMap::new(),
            cargando: false,
            error: None,
            respondiendo: None,
            enviando: false,
            texto,
        };
        vista.cargar(cx);
        vista
    }

    /// La de `tarea_id`, reutilizando la de la ranura si es de la misma tarea.
    pub fn para<V>(
        ranura: &mut Option<Entity<Self>>,
        tarea_id: i64,
        window: &mut Window,
        cx: &mut Context<V>,
    ) -> Entity<Self> {
        match ranura {
            Some(c) if c.read(cx).tarea_id == tarea_id => c.clone(),
            _ => ranura
                .insert(cx.new(|cx| Self::new(tarea_id, window, cx)))
                .clone(),
        }
    }

    fn cargar(&mut self, cx: &mut Context<Self>) {
        // Una tarea creada sin conexión aún no existe en el servidor.
        if self.tarea_id < 0 {
            return;
        }
        self.cargando = true;
        self.error = None;
        cx.notify();
        let api = crate::api(cx);
        let id = self.tarea_id;
        cx.spawn(async move |this, cx| {
            let (comentarios, actividad) = cx
                .background_spawn(async move {
                    (
                        api.get::<PaginaComentarios>(&format!(
                            "/tareas/{id}/comentarios?limite=100"
                        )),
                        api.get::<PaginaActividad>(&format!("/tareas/{id}/actividad?limite=30")),
                    )
                })
                .await;
            this.update(cx, |this, cx| {
                this.cargando = false;
                match comentarios {
                    Ok(p) => this.comentarios = p.datos,
                    Err(e) => this.error = Some(e.mensaje.into()),
                }
                if let Ok(a) = actividad {
                    this.actividad = a.datos;
                    this.nombres = a.nombres;
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn enviar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let contenido = self.texto.read(cx).value().trim().to_string();
        if contenido.is_empty() || self.enviando {
            return;
        }
        self.enviando = true;
        cx.notify();
        let api = crate::api(cx);
        let ruta = format!("/tareas/{}/comentarios", self.tarea_id);
        let cuerpo = json!({ "contenido": contenido, "padreId": self.respondiendo });
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.post::<Comentario>(&ruta, cuerpo) })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.enviando = false;
                match r {
                    Ok(c) => {
                        this.comentarios.push(c);
                        this.respondiendo = None;
                        this.texto.update(cx, |t, cx| t.set_value("", window, cx));
                    }
                    Err(e) => window.push_notification(
                        Notification::error(format!("No se pudo comentar: {e}")),
                        cx,
                    ),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn eliminar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        let ruta = format!("/tareas/{}/comentarios/{id}", self.tarea_id);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx.background_spawn(async move { api.delete(&ruta) }).await;
            this.update_in(cx, |this, window, cx| match r {
                Ok(()) => {
                    this.comentarios
                        .retain(|c| c.id != id && c.padre_id != Some(id));
                    cx.notify();
                }
                Err(e) => window.push_notification(
                    Notification::error(format!("No se pudo eliminar: {e}")),
                    cx,
                ),
            })
            .ok();
        })
        .detach();
    }

    fn confirmar_eliminar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let vista = cx.entity().downgrade();
        window.open_alert_dialog(cx, move |dialog, _, _| {
            let vista = vista.clone();
            dialog
                .title("¿Eliminar el comentario?")
                .child("También se eliminarán sus respuestas.")
                .button_props(
                    dialog::DialogButtonProps::default()
                        .ok_text("Eliminar")
                        .ok_variant(button::ButtonVariant::Danger)
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    vista.update(cx, |v, cx| v.eliminar(id, window, cx)).ok();
                    true
                })
        });
    }

    fn comentario(&self, c: &Comentario, respuesta: bool, cx: &mut Context<Self>) -> Div {
        let id = c.id;
        let mio = Some(c.autor_id) == self.yo;
        v_flex()
            .gap_1()
            .when(respuesta, |d| {
                d.ml_6().pl_3().border_l_2().border_color(cx.theme().border)
            })
            .child(
                h_flex()
                    .gap_2()
                    .text_xs()
                    .child(div().font_semibold().child(c.autor_nombre.clone()))
                    .child(
                        div()
                            .flex_1()
                            .text_color(cx.theme().muted_foreground)
                            .child(fecha_local(&c.created_at)),
                    )
                    .when(!respuesta, |d| {
                        d.child(
                            Button::new(("responder", id as u64))
                                .ghost()
                                .xsmall()
                                .label("Responder")
                                .on_click(cx.listener(move |this, _, window, cx| {
                                    this.respondiendo = Some(id);
                                    this.texto.update(cx, |t, cx| t.focus(window, cx));
                                    cx.notify();
                                })),
                        )
                    })
                    .when(mio, |d| {
                        d.child(
                            Button::new(("eliminar-comentario", id as u64))
                                .ghost()
                                .xsmall()
                                .label("Eliminar")
                                .on_click(cx.listener(move |this, _, window, cx| {
                                    this.confirmar_eliminar(id, window, cx)
                                })),
                        )
                    }),
            )
            .child(
                TextView::markdown(("comentario", id as u64), c.contenido.clone())
                    .text_sm()
                    .selectable(true),
            )
    }

    fn render_comentarios(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let (raices, respuestas) = agrupar(&self.comentarios);
        let respondiendo_a = self.respondiendo.and_then(|id| {
            self.comentarios
                .iter()
                .find(|c| c.id == id)
                .map(|c| c.autor_nombre.clone())
        });
        let mut hilos = Vec::with_capacity(raices.len());
        for c in raices {
            let mut hilo = v_flex().gap_2().child(self.comentario(c, false, cx));
            for r in respuestas.get(&c.id).into_iter().flatten() {
                hilo = hilo.child(self.comentario(r, true, cx));
            }
            hilos.push(hilo);
        }
        v_flex()
            .gap_3()
            .when(hilos.is_empty(), |d| {
                d.child(
                    div()
                        .text_sm()
                        .text_color(cx.theme().muted_foreground)
                        .child("Aún no hay comentarios."),
                )
            })
            .children(hilos)
            .child(
                v_flex()
                    .gap_2()
                    .when_some(respondiendo_a, |d, nombre| {
                        d.child(
                            h_flex()
                                .gap_2()
                                .text_xs()
                                .text_color(cx.theme().muted_foreground)
                                .child(format!("Respondiendo a {nombre}"))
                                .child(
                                    Button::new("cancelar-respuesta")
                                        .ghost()
                                        .xsmall()
                                        .label("Cancelar")
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            this.respondiendo = None;
                                            cx.notify();
                                        })),
                                ),
                        )
                    })
                    .child(Textarea::new(&self.texto).h(px(80.)))
                    .child(
                        h_flex().justify_end().child(
                            Button::new("enviar-comentario")
                                .primary()
                                .small()
                                .label("Comentar")
                                .loading(self.enviando)
                                .on_click(
                                    cx.listener(|this, _, window, cx| this.enviar(window, cx)),
                                ),
                        ),
                    ),
            )
    }

    fn render_actividad(&self, cx: &mut Context<Self>) -> impl IntoElement {
        v_flex()
            .gap_2()
            .when(self.actividad.is_empty(), |d| {
                d.child(
                    div()
                        .text_sm()
                        .text_color(cx.theme().muted_foreground)
                        .child("Sin actividad registrada."),
                )
            })
            .children(self.actividad.iter().map(|a| {
                h_flex()
                    .id(("actividad", a.id as u64))
                    .gap_2()
                    .text_sm()
                    .child(div().flex_1().child(describir(a, &self.nombres)))
                    .child(
                        div()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .child(fecha_local(&a.ocurrido_en)),
                    )
            }))
    }
}

impl Render for ConversacionTarea {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        if self.tarea_id < 0 {
            return v_flex().child(Alert::info(
                "conversacion-offline",
                "Los comentarios estarán disponibles cuando la tarea se sincronice.",
            ));
        }
        v_flex()
            .gap_3()
            .pt_2()
            .border_t_1()
            .border_color(cx.theme().border)
            .child(
                TabBar::new(("conversacion", self.tarea_id as u64))
                    .underline()
                    .small()
                    .selected_index(self.pestana)
                    .child(format!("Comentarios ({})", self.comentarios.len()))
                    .child("Actividad")
                    .on_click(cx.listener(|this, i: &usize, _, cx| {
                        this.pestana = *i;
                        cx.notify();
                    })),
            )
            .map(|d| match (&self.error, self.cargando) {
                (Some(e), _) => d.child(Alert::error("error-conversacion", e.clone())),
                (None, true) => d.child(Spinner::new()),
                _ if self.pestana == 0 => d.child(self.render_comentarios(cx)),
                _ => d.child(self.render_actividad(cx)),
            })
    }
}

/// Raíces en orden y respuestas por padre (las huérfanas pasan a raíz), como móvil.
fn agrupar(comentarios: &[Comentario]) -> (Vec<&Comentario>, HashMap<i64, Vec<&Comentario>>) {
    let mut raices = Vec::new();
    let mut respuestas: HashMap<i64, Vec<&Comentario>> = HashMap::new();
    for c in comentarios {
        match c.padre_id {
            Some(p) if comentarios.iter().any(|o| o.id == p) => {
                respuestas.entry(p).or_default().push(c)
            }
            _ => raices.push(c),
        }
    }
    (raices, respuestas)
}

/// Texto de una entrada de actividad (mismos textos que móvil y web).
fn describir(a: &Actividad, nombres: &HashMap<String, String>) -> String {
    let actor = match a.actor_id {
        Some(id) => nombres
            .get(&id.to_string())
            .cloned()
            .unwrap_or_else(|| "Alguien".into()),
        None => "Sistema".into(),
    };
    match a.evento.as_str() {
        "tarea.creada" => format!("{actor} creó la tarea"),
        "tarea.actualizada" => format!("{actor} actualizó la tarea"),
        "tarea.estadoCambiado" => {
            let nuevo = a.datos.get("nuevo").and_then(Value::as_str).and_then(|e| {
                crate::modelos::EstadoTarea::TODOS
                    .into_iter()
                    .find(|x| x.api() == e)
            });
            match nuevo {
                Some(e) => format!("{actor} cambió el estado a «{}»", e.etiqueta()),
                None => format!("{actor} cambió el estado"),
            }
        }
        "tarea.responsablesAsignados" => format!("{actor} actualizó los responsables"),
        "tarea.movida" => format!("{actor} movió la tarea"),
        "tarea.eliminada" => format!("{actor} eliminó la tarea"),
        "tarea.restaurada" => format!("{actor} restauró la tarea"),
        "tarea.comentada" => format!("{actor} añadió un comentario"),
        _ => format!("{actor} registró un cambio"),
    }
}

/// Instante ISO en la zona del sistema: «03/12/2026 09:00».
pub(crate) fn fecha_local(iso: &str) -> String {
    iso.parse::<jiff::Timestamp>()
        .map(|t| {
            t.to_zoned_datetime(jiff::tz::TimeZone::system())
                .strftime("%d/%m/%Y %H:%M")
                .to_string()
        })
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    // Sin `super::*`: traería el `test` de gpui_kit en lugar del de std.
    use super::{Actividad, Comentario, agrupar, describir};
    use serde_json::json;
    use std::collections::HashMap;

    fn c(id: i64, padre: Option<i64>) -> Comentario {
        Comentario {
            id,
            autor_id: 1,
            autor_nombre: "Ana".into(),
            contenido: String::new(),
            created_at: String::new(),
            padre_id: padre,
        }
    }

    #[test]
    fn agrupa_hilos_y_huerfanas_van_a_raiz() {
        let lista = [c(1, None), c(2, Some(1)), c(3, Some(99))];
        let (raices, respuestas) = agrupar(&lista);
        assert_eq!(raices.iter().map(|c| c.id).collect::<Vec<_>>(), [1, 3]);
        assert_eq!(respuestas[&1][0].id, 2);
    }

    #[test]
    fn describe_cambio_de_estado() {
        let a = Actividad {
            id: 1,
            evento: "tarea.estadoCambiado".into(),
            datos: json!({ "nuevo": "en_progreso" }),
            actor_id: Some(5),
            ocurrido_en: String::new(),
        };
        let nombres = HashMap::from([("5".to_string(), "Luis".to_string())]);
        assert_eq!(
            describir(&a, &nombres),
            "Luis cambió el estado a «En progreso»"
        );
    }
}
