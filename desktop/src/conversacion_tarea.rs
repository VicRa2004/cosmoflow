//! Comentarios (con respuestas de un nivel) y actividad de una tarea, como `ComentariosTarea`
//! y `ActividadTarea` de la web. Se muestra bajo el detalle en Pendientes y en Tareas.

use std::collections::HashMap;

use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    alert::Alert,
    button::{Button, ButtonVariants as _},
    input::{InputEvent, Textarea, TextareaState},
    notification::Notification,
    spinner::Spinner,
    tab::TabBar,
    text::TextView,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::eventos::{Recurso, al_cambiar};
use crate::modelos::{Equipo, MiembroOrganizacion, Proyecto, Tarea};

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
    #[serde(default)]
    token_personal_id: Option<i64>,
    #[serde(default)]
    cliente_nombre: Option<String>,
}

#[derive(Deserialize)]
struct PaginaComentarios {
    datos: Vec<Comentario>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Actividad {
    pub id: i64,
    evento: String,
    #[serde(default)]
    datos: Value,
    actor_id: Option<i64>,
    #[serde(default)]
    pub token_personal_id: Option<i64>,
    #[serde(default)]
    pub cliente_nombre: Option<String>,
    pub ocurrido_en: String,
}

impl Actividad {
    pub fn tarea_id(&self) -> Option<i64> {
        self.datos.get("tareaId").and_then(Value::as_i64)
    }
}

#[derive(Deserialize)]
pub(crate) struct PaginaActividad {
    pub datos: Vec<Actividad>,
    #[serde(default)]
    pub nombres: HashMap<String, String>,
    /// Títulos por id; solo en la actividad de una organización.
    #[serde(default)]
    pub tareas: HashMap<String, String>,
    #[serde(default, rename = "hayMas")]
    hay_mas: bool,
}

/// Persona mencionable: `(usuarioId, nombre)`.
type Mencionable = (i64, String);

const LIMITE_ACTIVIDAD: usize = 30;

pub struct ConversacionTarea {
    tarea_id: i64,
    /// Destino de la tarea compartida (organización, equipo, proyecto); `None` si es personal.
    destino: Option<(i64, Option<i64>, Option<i64>)>,
    yo: Option<i64>,
    pestana: usize,
    comentarios: Vec<Comentario>,
    actividad: Vec<Actividad>,
    nombres: HashMap<String, String>,
    hay_mas_actividad: bool,
    cargando_mas: bool,
    /// Miembros del destino que se pueden mencionar con `@`.
    miembros: Vec<Mencionable>,
    /// Menciones del texto en edición (elegidas en el menú o del comentario que se edita).
    menciones: Vec<Mencionable>,
    /// `@consulta` que se está escribiendo: (inicio del `@`, consulta).
    consulta: Option<(usize, String)>,
    /// Comentario propio que se está editando (el envío hace `PUT`).
    editando: Option<i64>,
    cargando: bool,
    error: Option<SharedString>,
    /// Comentario al que se responde (`padreId`).
    respondiendo: Option<i64>,
    enviando: bool,
    texto: Entity<TextareaState>,
    _suscripcion: Subscription,
    _cambios: Subscription,
}

impl ConversacionTarea {
    pub fn new(tarea: &Tarea, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let texto = cx.new(|cx| {
            TextareaState::new(window, cx).soft_wrap(true).placeholder(
                if tarea.organizacion_id.is_some() {
                    "Escribe un comentario… (Markdown, @ para mencionar)"
                } else {
                    "Escribe un comentario… (Markdown)"
                },
            )
        });
        let _suscripcion = cx.subscribe_in(&texto, window, |this, estado, e, _, cx| {
            if matches!(e, InputEvent::Change) {
                let estado = estado.read(cx);
                let consulta = if this.miembros.is_empty() {
                    None
                } else {
                    consulta_mencion(&estado.value(), estado.cursor())
                };
                if consulta != this.consulta {
                    this.consulta = consulta;
                    cx.notify();
                }
            }
        });
        let mut vista = Self {
            tarea_id: tarea.id,
            destino: tarea
                .organizacion_id
                .map(|o| (o, tarea.equipo_id, tarea.proyecto_id)),
            yo: crate::api(cx).usuario().map(|u| u.id),
            pestana: 0,
            comentarios: vec![],
            actividad: vec![],
            nombres: HashMap::new(),
            hay_mas_actividad: false,
            cargando_mas: false,
            miembros: vec![],
            menciones: vec![],
            consulta: None,
            editando: None,
            cargando: false,
            error: None,
            respondiendo: None,
            enviando: false,
            texto,
            _suscripcion,
            _cambios: al_cambiar(Recurso::Tareas, window, cx, |this, _, cx| {
                this.refrescar(cx)
            }),
        };
        vista.cargar(cx);
        vista
    }

    /// La de `tarea`, reutilizando la de la ranura si es de la misma tarea.
    pub fn para<V>(
        ranura: &mut Option<Entity<Self>>,
        tarea: &Tarea,
        window: &mut Window,
        cx: &mut Context<V>,
    ) -> Entity<Self> {
        match ranura {
            Some(c) if c.read(cx).tarea_id == tarea.id => c.clone(),
            _ => ranura
                .insert(cx.new(|cx| Self::new(tarea, window, cx)))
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
        let destino = self.destino;
        cx.spawn(async move |this, cx| {
            let (comentarios, actividad, miembros) = cx
                .background_spawn(async move {
                    (
                        api.get::<PaginaComentarios>(&format!(
                            "/tareas/{id}/comentarios?limite=100"
                        )),
                        api.get::<PaginaActividad>(&format!(
                            "/tareas/{id}/actividad?limite={LIMITE_ACTIVIDAD}"
                        )),
                        destino
                            .map(|d| cargar_mencionables(&api, d))
                            .unwrap_or_default(),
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
                    this.hay_mas_actividad = a.hay_mas;
                }
                this.miembros = miembros;
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Algo escrito o en edición que se perdería al cambiar de tarea.
    pub fn tiene_borrador(&self, cx: &App) -> bool {
        self.editando.is_some() || !self.texto.read(cx).value().trim().is_empty()
    }

    /// Trae comentarios y actividad nuevos sin tocar el composer ni lo ya paginado.
    fn refrescar(&mut self, cx: &mut Context<Self>) {
        if self.tarea_id < 0 || self.cargando {
            return;
        }
        let api = crate::api(cx);
        let id = self.tarea_id;
        cx.spawn(async move |this, cx| {
            let (comentarios, actividad) = cx
                .background_spawn(async move {
                    (
                        api.get::<PaginaComentarios>(&format!(
                            "/tareas/{id}/comentarios?limite=100"
                        )),
                        api.get::<PaginaActividad>(&format!(
                            "/tareas/{id}/actividad?limite={LIMITE_ACTIVIDAD}"
                        )),
                    )
                })
                .await;
            this.update(cx, |this, cx| {
                if let Ok(p) = comentarios {
                    this.comentarios = p.datos;
                    this.error = None;
                }
                if let Ok(a) = actividad {
                    // Con más de una página cargada, lo anterior a esta se conserva.
                    match a.datos.last().map(|u| u.id) {
                        Some(ultimo) if a.hay_mas => {
                            let previas = std::mem::take(&mut this.actividad);
                            let paginada = previas.iter().any(|x| x.id < ultimo);
                            this.actividad = a.datos;
                            this.actividad
                                .extend(previas.into_iter().filter(|x| x.id < ultimo));
                            if !paginada {
                                this.hay_mas_actividad = true;
                            }
                        }
                        _ => {
                            this.actividad = a.datos;
                            this.hay_mas_actividad = a.hay_mas;
                        }
                    }
                    this.nombres.extend(a.nombres);
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn enviar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let texto = self.texto.read(cx).value().trim().to_string();
        if texto.is_empty() || self.enviando {
            return;
        }
        let conocidos: Vec<Mencionable> = self
            .miembros
            .iter()
            .chain(&self.menciones)
            .cloned()
            .collect();
        let contenido = serializar_menciones(&texto, &conocidos);
        self.enviando = true;
        cx.notify();
        let api = crate::api(cx);
        let ruta = format!("/tareas/{}/comentarios", self.tarea_id);
        let editando = self.editando;
        let padre = self.respondiendo;
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    match editando {
                        Some(id) => api.put::<Comentario>(
                            &format!("{ruta}/{id}"),
                            json!({ "contenido": contenido }),
                        ),
                        None => api.post::<Comentario>(
                            &ruta,
                            json!({ "contenido": contenido, "padreId": padre }),
                        ),
                    }
                })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.enviando = false;
                match r {
                    Ok(c) => {
                        match this.comentarios.iter_mut().find(|x| x.id == c.id) {
                            Some(local) => *local = c,
                            None => this.comentarios.push(c),
                        }
                        this.limpiar_composer(window, cx);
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

    fn limpiar_composer(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.respondiendo = None;
        self.editando = None;
        self.menciones.clear();
        self.consulta = None;
        self.texto.update(cx, |t, cx| t.set_value("", window, cx));
        cx.notify();
    }

    /// Carga el comentario propio en el cuadro de texto, con las menciones como `@Nombre`.
    fn editar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let Some(c) = self.comentarios.iter().find(|c| c.id == id) else {
            return;
        };
        let (texto, menciones) = deserializar_menciones(&c.contenido);
        self.editando = Some(id);
        self.respondiendo = None;
        self.menciones = menciones;
        self.texto.update(cx, |t, cx| {
            t.set_value(texto, window, cx);
            t.focus(window, cx);
        });
        cx.notify();
    }

    /// Sustituye la `@consulta` en curso por `@Nombre ` y recuerda su id.
    fn elegir_mencion(&mut self, m: Mencionable, window: &mut Window, cx: &mut Context<Self>) {
        let Some((inicio, _)) = self.consulta.take() else {
            return;
        };
        let insertado = format!("@{} ", m.1);
        self.texto.update(cx, |t, cx| {
            let fin = t.cursor();
            t.set_selected_range(inicio..fin, cx);
            t.replace(insertado, window, cx);
            t.focus(window, cx);
        });
        if !self.menciones.contains(&m) {
            self.menciones.push(m);
        }
        cx.notify();
    }

    /// Siguiente página de actividad (`antesDe` = id de la última recibida).
    fn cargar_mas_actividad(&mut self, cx: &mut Context<Self>) {
        let Some(ultima) = self.actividad.last().map(|a| a.id) else {
            return;
        };
        if self.cargando_mas {
            return;
        }
        self.cargando_mas = true;
        cx.notify();
        let api = crate::api(cx);
        let ruta = format!(
            "/tareas/{}/actividad?limite={LIMITE_ACTIVIDAD}&antesDe={ultima}",
            self.tarea_id
        );
        cx.spawn(async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.get::<PaginaActividad>(&ruta) })
                .await;
            this.update(cx, |this, cx| {
                this.cargando_mas = false;
                match r {
                    Ok(p) => {
                        this.actividad.extend(p.datos);
                        this.nombres.extend(p.nombres);
                        this.hay_mas_actividad = p.hay_mas;
                    }
                    Err(e) => this.error = Some(e.mensaje.into()),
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
                    .when_some(
                        insignia_origen(c.token_personal_id, c.cliente_nombre.as_deref(), cx),
                        |d, insignia| d.child(insignia),
                    )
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
                                    this.editando = None;
                                    this.respondiendo = Some(id);
                                    this.texto.update(cx, |t, cx| t.focus(window, cx));
                                    cx.notify();
                                })),
                        )
                    })
                    .when(mio, |d| {
                        d.child(
                            Button::new(("editar-comentario", id as u64))
                                .ghost()
                                .xsmall()
                                .label("Editar")
                                .on_click(cx.listener(move |this, _, window, cx| {
                                    this.editar(id, window, cx)
                                })),
                        )
                        .child(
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
                    .when(self.editando.is_some(), |d| {
                        d.child(
                            h_flex()
                                .gap_2()
                                .text_xs()
                                .text_color(cx.theme().muted_foreground)
                                .child("Editando tu comentario")
                                .child(
                                    Button::new("cancelar-edicion")
                                        .ghost()
                                        .xsmall()
                                        .label("Cancelar")
                                        .on_click(cx.listener(|this, _, window, cx| {
                                            this.limpiar_composer(window, cx)
                                        })),
                                ),
                        )
                    })
                    .child(Textarea::new(&self.texto).h(px(80.)))
                    .child(self.render_sugerencias(cx))
                    .child(
                        h_flex().justify_end().child(
                            Button::new("enviar-comentario")
                                .primary()
                                .small()
                                .label(if self.editando.is_some() {
                                    "Guardar"
                                } else {
                                    "Comentar"
                                })
                                .loading(self.enviando)
                                .on_click(
                                    cx.listener(|this, _, window, cx| this.enviar(window, cx)),
                                ),
                        ),
                    ),
            )
    }

    /// Menú «Etiquetar persona» mientras se escribe `@consulta`.
    fn render_sugerencias(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let sugerencias = self
            .consulta
            .as_ref()
            .map(|(_, q)| filtrar_mencionables(&self.miembros, q))
            .unwrap_or_default();
        v_flex()
            .when(!sugerencias.is_empty(), |d| {
                d.p_1()
                    .gap_0p5()
                    .rounded_md()
                    .border_1()
                    .border_color(cx.theme().border)
                    .child(
                        div()
                            .px_2()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .child("Etiquetar persona"),
                    )
            })
            .children(sugerencias.into_iter().map(|m| {
                Button::new(("mencionar", m.0 as u64))
                    .ghost()
                    .xsmall()
                    .justify_start()
                    .label(m.1.clone())
                    .on_click(cx.listener(move |this, _, window, cx| {
                        this.elegir_mencion(m.clone(), window, cx)
                    }))
            }))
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
                    .child(
                        h_flex()
                            .flex_1()
                            .min_w_0()
                            .flex_wrap()
                            .gap_1p5()
                            .child(div().child(describir(a, &self.nombres)))
                            .when_some(
                                insignia_origen(
                                    a.token_personal_id,
                                    a.cliente_nombre.as_deref(),
                                    cx,
                                ),
                                |d, insignia| d.child(insignia),
                            ),
                    )
                    .child(
                        div()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .child(fecha_local(&a.ocurrido_en)),
                    )
            }))
            .when(self.hay_mas_actividad, |d| {
                d.child(
                    h_flex().child(
                        Button::new("mas-actividad")
                            .ghost()
                            .small()
                            .label("Ver más")
                            .loading(self.cargando_mas)
                            .on_click(cx.listener(|this, _, _, cx| this.cargar_mas_actividad(cx))),
                    ),
                )
            })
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
pub(crate) fn describir(a: &Actividad, nombres: &HashMap<String, String>) -> String {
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

/// Miembros del destino, como `useMiembrosDestino` de la web: toda la organización o solo
/// los de su equipo / proyecto (equipos del proyecto + integrantes).
fn cargar_mencionables(
    api: &crate::api::Api,
    (org, equipo, proyecto): (i64, Option<i64>, Option<i64>),
) -> Vec<Mencionable> {
    let Ok(miembros) =
        api.get::<Vec<MiembroOrganizacion>>(&format!("/organizaciones/{org}/miembros"))
    else {
        return vec![];
    };
    let (equipos, proyectos) = if equipo.is_some() || proyecto.is_some() {
        (
            api.get::<Vec<Equipo>>(&format!("/organizaciones/{org}/equipos"))
                .unwrap_or_default(),
            api.get::<Vec<Proyecto>>(&format!("/organizaciones/{org}/proyectos"))
                .unwrap_or_default(),
        )
    } else {
        (vec![], vec![])
    };
    mencionables(&miembros, &equipos, &proyectos, equipo, proyecto)
}

fn mencionables(
    miembros: &[MiembroOrganizacion],
    equipos: &[Equipo],
    proyectos: &[Proyecto],
    equipo_id: Option<i64>,
    proyecto_id: Option<i64>,
) -> Vec<Mencionable> {
    let proyecto = proyectos.iter().find(|p| Some(p.id) == proyecto_id);
    let equipo_ids = match equipo_id {
        Some(e) => vec![e],
        None => proyecto.map(|p| p.equipo_ids.clone()).unwrap_or_default(),
    };
    let de_organizacion = equipo_id.is_none() && proyecto_id.is_none();
    let posible = |uid: i64| {
        equipos
            .iter()
            .filter(|e| equipo_ids.contains(&e.id))
            .any(|e| e.miembros.iter().any(|m| m.usuario_id == uid))
            || proyecto.is_some_and(|p| p.integrante_ids.contains(&uid))
    };
    miembros
        .iter()
        .filter(|m| de_organizacion || posible(m.usuario_id))
        .map(|m| (m.usuario_id, m.nombre.clone()))
        .collect()
}

/// Hasta 6 cuyo nombre contiene la consulta (sin distinguir mayúsculas).
fn filtrar_mencionables(miembros: &[Mencionable], consulta: &str) -> Vec<Mencionable> {
    let q = consulta.to_lowercase();
    miembros
        .iter()
        .filter(|(_, n)| n.to_lowercase().contains(&q))
        .take(6)
        .cloned()
        .collect()
}

/// Puede ir justo antes de `@`: inicio, espacio o puntuación de apertura (como la web).
fn abre_mencion(c: char) -> bool {
    c.is_whitespace() || "([{\"'¿¡".contains(c)
}

/// `@consulta` que termina en el cursor (offset UTF-8): (inicio del `@`, consulta).
fn consulta_mencion(texto: &str, cursor: usize) -> Option<(usize, String)> {
    let antes = texto.get(..cursor)?;
    let arroba = antes.rfind('@')?;
    let consulta = &antes[arroba + 1..];
    let previo = antes[..arroba].chars().next_back();
    (previo.is_none_or(abre_mencion) && !consulta.contains('\n') && consulta.chars().count() <= 40)
        .then(|| (arroba, consulta.to_string()))
}

/// `@Nombre` → `[@Nombre](mencion:ID)` para que el backend avise a los mencionados.
/// Prueba primero los nombres largos para que `@Ana` no capture `@Ana María`.
fn serializar_menciones(texto: &str, conocidos: &[Mencionable]) -> String {
    let mut nombres: Vec<&Mencionable> = conocidos.iter().filter(|m| !m.1.is_empty()).collect();
    nombres.sort_by_key(|m| std::cmp::Reverse(m.1.len()));
    let cierra = |c: char| c.is_whitespace() || ".,;:!?])}\"'".contains(c);
    let mut salida = String::with_capacity(texto.len());
    let mut i = 0;
    while let Some(rel) = texto[i..].find('@') {
        let arroba = i + rel;
        salida.push_str(&texto[i..arroba]);
        let tras = &texto[arroba + 1..];
        let encontrado = texto[..arroba]
            .chars()
            .next_back()
            .is_none_or(abre_mencion)
            .then(|| {
                nombres.iter().find(|(_, n)| {
                    tras.strip_prefix(n.as_str())
                        .is_some_and(|r| r.chars().next().is_none_or(cierra))
                })
            })
            .flatten();
        match encontrado {
            Some((id, n)) => {
                salida.push_str(&format!("[@{n}](mencion:{id})"));
                i = arroba + 1 + n.len();
            }
            None => {
                salida.push('@');
                i = arroba + 1;
            }
        }
    }
    salida.push_str(&texto[i..]);
    salida
}

/// `[@Nombre](mencion:ID)` → `@Nombre`, para editar sin ver la sintaxis del enlace.
fn deserializar_menciones(contenido: &str) -> (String, Vec<Mencionable>) {
    let mut texto = String::with_capacity(contenido.len());
    let mut menciones = Vec::new();
    let mut resto = contenido;
    while let Some(i) = resto.find("[@") {
        texto.push_str(&resto[..i]);
        let tras = &resto[i + 2..];
        let mencion = tras.split_once("](mencion:").and_then(|(nombre, r)| {
            let fin = r.find(')')?;
            let id = r[..fin].parse::<i64>().ok()?;
            (!nombre.is_empty() && !nombre.contains(']')).then(|| (nombre, id, &r[fin + 1..]))
        });
        match mencion {
            Some((nombre, id, r)) => {
                texto.push('@');
                texto.push_str(nombre);
                if !menciones.iter().any(|(x, _)| *x == id) {
                    menciones.push((id, nombre.to_string()));
                }
                resto = r;
            }
            None => {
                texto.push_str("[@");
                resto = tras;
            }
        }
    }
    texto.push_str(resto);
    (texto, menciones)
}

/// Texto de la insignia de origen cuando la acción vino de un token personal o agente.
pub(crate) fn etiqueta_origen(
    token_personal_id: Option<i64>,
    cliente_nombre: Option<&str>,
) -> Option<String> {
    let nombre = cliente_nombre.map(str::trim).filter(|s| !s.is_empty());
    if token_personal_id.is_none() && nombre.is_none() {
        return None;
    }
    Some(match nombre {
        Some(n) => format!("vía {n}"),
        None => "vía token".into(),
    })
}

/// Insignia discreta para distinguir acciones vía token/agente frente a sesión humana.
pub(crate) fn insignia_origen(
    token_personal_id: Option<i64>,
    cliente_nombre: Option<&str>,
    cx: &App,
) -> Option<Div> {
    let etiqueta = etiqueta_origen(token_personal_id, cliente_nombre)?;
    Some(
        div()
            .flex_none()
            .px_1p5()
            .py_0p5()
            .rounded(cx.theme().radius)
            .border_1()
            .border_color(cx.theme().border)
            .bg(cx.theme().secondary)
            .text_xs()
            .text_color(cx.theme().muted_foreground)
            .child(etiqueta),
    )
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
    use super::{
        Actividad, Comentario, agrupar, consulta_mencion, describir, deserializar_menciones,
        etiqueta_origen, filtrar_mencionables, mencionables, serializar_menciones,
    };
    use crate::modelos::{Equipo, MiembroEquipo, MiembroOrganizacion, Proyecto};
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
            token_personal_id: None,
            cliente_nombre: None,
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
            token_personal_id: None,
            cliente_nombre: None,
            ocurrido_en: String::new(),
        };
        let nombres = HashMap::from([("5".to_string(), "Luis".to_string())]);
        assert_eq!(
            describir(&a, &nombres),
            "Luis cambió el estado a «En progreso»"
        );
    }

    #[test]
    fn etiqueta_origen_y_deserializacion() {
        assert_eq!(etiqueta_origen(None, None), None);
        assert_eq!(etiqueta_origen(None, Some("   ")), None);
        assert_eq!(etiqueta_origen(Some(4), None).as_deref(), Some("vía token"));
        assert_eq!(
            etiqueta_origen(Some(4), Some("Claude Code")).as_deref(),
            Some("vía Claude Code")
        );

        let comentario: Comentario = serde_json::from_value(json!({
            "id": 10,
            "autorId": 1,
            "autorNombre": "Ana",
            "contenido": "Hola",
            "createdAt": "2026-12-27T10:00:00Z",
            "padreId": null,
            "tokenPersonalId": 7,
            "clienteNombre": "Claude Code"
        }))
        .unwrap();
        assert_eq!(comentario.token_personal_id, Some(7));
        assert_eq!(comentario.cliente_nombre.as_deref(), Some("Claude Code"));

        let actividad: Actividad = serde_json::from_value(json!({
            "id": 20,
            "evento": "tarea.creada",
            "datos": { "tareaId": 1 },
            "actorId": 1,
            "ocurridoEn": "2026-12-27T10:00:00Z"
        }))
        .unwrap();
        assert_eq!(actividad.token_personal_id, None);
        assert_eq!(actividad.cliente_nombre, None);
    }

    #[test]
    fn serializa_menciones_prefiriendo_el_nombre_mas_largo() {
        let conocidos = [(1, "Ana".to_string()), (2, "Ana María".to_string())];
        assert_eq!(
            serializar_menciones("Hola @Ana María y @Ana, mira correo@Ana", &conocidos),
            "Hola [@Ana María](mencion:2) y [@Ana](mencion:1), mira correo@Ana"
        );
        assert_eq!(serializar_menciones("@Anabel", &conocidos), "@Anabel");
    }

    #[test]
    fn deserializar_y_serializar_es_ida_y_vuelta() {
        let original = "Ojo [@Luis Pérez](mencion:7): revisa [enlace](https://x.y)";
        let (texto, menciones) = deserializar_menciones(original);
        assert_eq!(texto, "Ojo @Luis Pérez: revisa [enlace](https://x.y)");
        assert_eq!(menciones, [(7, "Luis Pérez".to_string())]);
        assert_eq!(serializar_menciones(&texto, &menciones), original);
    }

    #[test]
    fn detecta_la_consulta_en_curso() {
        assert_eq!(consulta_mencion("hola @lu", 8), Some((5, "lu".into())));
        assert_eq!(consulta_mencion("@", 1), Some((0, String::new())));
        assert_eq!(consulta_mencion("correo@lu", 9), None);
        assert_eq!(consulta_mencion("@lu\nx", 5), None);
        assert_eq!(
            consulta_mencion("¿@é", "¿@é".len()),
            Some(("¿".len(), "é".into()))
        );
    }

    #[test]
    fn filtra_mencionables_por_destino_y_consulta() {
        let m = |id: i64, n: &str| MiembroOrganizacion {
            usuario_id: id,
            nombre: n.into(),
            ..Default::default()
        };
        let miembros = [m(1, "Ana"), m(2, "Luis"), m(3, "Sofía")];
        let equipos = [Equipo {
            id: 10,
            miembros: vec![MiembroEquipo {
                usuario_id: 2,
                puede_crear_tareas: false,
            }],
            ..Default::default()
        }];
        let proyectos = [Proyecto {
            id: 20,
            equipo_ids: vec![10],
            integrante_ids: vec![3],
            ..Default::default()
        }];
        let ids = |v: Vec<(i64, String)>| v.into_iter().map(|x| x.0).collect::<Vec<_>>();
        assert_eq!(
            ids(mencionables(&miembros, &equipos, &proyectos, None, None)),
            [1, 2, 3]
        );
        assert_eq!(
            ids(mencionables(
                &miembros,
                &equipos,
                &proyectos,
                Some(10),
                None
            )),
            [2]
        );
        assert_eq!(
            ids(mencionables(
                &miembros,
                &equipos,
                &proyectos,
                None,
                Some(20)
            )),
            [2, 3]
        );
        let todos = mencionables(&miembros, &[], &[], None, None);
        assert_eq!(ids(filtrar_mencionables(&todos, "SO")), [3]);
    }
}
