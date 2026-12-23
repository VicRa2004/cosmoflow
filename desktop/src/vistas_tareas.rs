//! Tareas de un proyecto u organización como lista, tablero, calendario o línea de tiempo.
//! Cada proyecto recuerda su vista en este equipo (como la web en el navegador).

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme, alert::Alert, button::Button, checkbox::Checkbox, notification::Notification,
    spinner::Spinner, tab::TabBar,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::calendario::{CalendarioView, FechaCivil, dias_en_mes, mover_mes, nombre_mes};
use crate::editor_tarea::{self, Ambito, color_hex};
use crate::eventos::{Recurso, al_cambiar};
use crate::modelos::{EstadoTarea, Pagina, Tarea};
use crate::tareas::{columnas_tablero, tarjeta};

#[derive(Clone, Copy, PartialEq, Eq, Default, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Vista {
    #[default]
    Lista,
    Tablero,
    Calendario,
    Linea,
}

const VISTAS: [(Vista, &str); 4] = [
    (Vista::Lista, "Lista"),
    (Vista::Tablero, "Tablero"),
    (Vista::Calendario, "Calendario"),
    (Vista::Linea, "Línea de tiempo"),
];

/// Se creó, editó o cambió de estado alguna tarea: el progreso y las métricas quedan viejos.
pub struct TareasCambiadas;
impl EventEmitter<TareasCambiadas> for VistasTareas {}

pub struct VistasTareas {
    pub ambito: Ambito,
    vista: Vista,
    tareas: Vec<Tarea>,
    total: i64,
    cargando: bool,
    error: Option<SharedString>,
    revision: u64,
    /// Trae sus propias tareas; se crea al abrir la vista Calendario.
    calendario: Option<(Entity<CalendarioView>, Subscription)>,
    /// Línea de tiempo: mes entero en lugar de semana, y un día del rango visible.
    por_mes: bool,
    ancla: FechaCivil,
    _cambios: Subscription,
}

/// Inicio y fin de la barra de una tarea; con una sola fecha, dura ese día.
fn fechas(t: &Tarea) -> Option<(FechaCivil, FechaCivil)> {
    let leer = |f: &Option<String>| f.as_deref().and_then(FechaCivil::parsear);
    let (inicio, fin) = (leer(&t.fecha_inicio), leer(&t.fecha_vencimiento));
    Some((inicio.or(fin)?, fin.or(inicio)?))
}

/// Primer día y número de días del rango visible de la línea de tiempo.
fn rango_visible(ancla: FechaCivil, por_mes: bool) -> (FechaCivil, i64) {
    if por_mes {
        let primero = FechaCivil { dia: 1, ..ancla };
        (primero, i64::from(dias_en_mes(ancla.anio, ancla.mes)))
    } else {
        let lunes = ancla.dias_desde_epoch() - ancla.dia_semana_lunes0() as i64;
        (FechaCivil::desde_dias_epoch(lunes), 7)
    }
}

/// Tramo visible de una tarea, en días desde `desde`: `(primero, cuántos)`; `None` si queda fuera.
fn tramo(t: &Tarea, desde: FechaCivil, dias: i64) -> Option<(i64, i64)> {
    let (inicio, fin) = fechas(t)?;
    let a = inicio.diferencia_dias(desde).max(0);
    let b = fin.diferencia_dias(desde).min(dias - 1);
    (a <= b).then_some((a, b - a + 1))
}

impl VistasTareas {
    pub fn new(ambito: Ambito, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let vista = ambito
            .proyecto_id
            .map(|id| crate::preferencias::vista_proyecto(id, cx))
            .unwrap_or_default();
        let mut yo = Self {
            ambito,
            vista,
            tareas: vec![],
            total: 0,
            cargando: false,
            error: None,
            revision: 0,
            calendario: None,
            por_mes: false,
            ancla: FechaCivil::hoy_local(),
            _cambios: al_cambiar(Recurso::Tareas, window, cx, Self::refrescar),
        };
        yo.cargar(window, cx);
        yo
    }

    fn ruta(&self) -> String {
        // shortcut: las 200 primeras, como la web (con aviso); paginar si un proyecto tiene más.
        let ruta = "/tareas?limite=200";
        match self.ambito {
            Ambito {
                proyecto_id: Some(id),
                ..
            } => format!("{ruta}&proyectoId={id}"),
            Ambito {
                organizacion_id: Some(id),
                ..
            } => format!("{ruta}&organizacionId={id}"),
            _ => ruta.into(),
        }
    }

    pub fn cargar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.vista == Vista::Calendario {
            self.calendario = None;
        }
        self.pedir(false, window, cx);
    }

    /// El calendario se refresca solo, sin recrearlo.
    fn refrescar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.pedir(!self.cargando, window, cx);
    }

    fn pedir(&mut self, silenciosa: bool, window: &mut Window, cx: &mut Context<Self>) {
        self.revision += 1;
        let revision = self.revision;
        if !silenciosa {
            self.cargando = true;
            self.error = None;
        }
        cx.notify();

        let api = crate::api(cx);
        let ruta = self.ruta();
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.get::<Pagina<Tarea>>(&ruta) })
                .await;
            this.update(cx, |this, cx| {
                if this.revision != revision {
                    return;
                }
                this.cargando = false;
                match r {
                    Ok(p) => {
                        this.error = None;
                        this.total = p.total_elementos;
                        this.tareas = p.datos;
                    }
                    Err(e) if !silenciosa => this.error = Some(e.mensaje.into()),
                    Err(_) => {}
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn cambiar_vista(&mut self, vista: Vista, cx: &mut Context<Self>) {
        self.vista = vista;
        self.calendario = None;
        if let Some(id) = self.ambito.proyecto_id {
            crate::preferencias::recordar_vista_proyecto(id, vista, cx);
        }
        cx.notify();
    }

    fn cambiar_estado(
        &mut self,
        id: i64,
        estado: EstadoTarea,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    api.put::<Tarea>(&format!("/tareas/{id}"), json!({ "estado": estado.api() }))
                })
                .await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(t) => {
                        if let Some(local) = this.tareas.iter_mut().find(|x| x.id == t.id) {
                            *local = t;
                        }
                        cx.emit(TareasCambiadas);
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Editor completo; sin tarea, crea una en este proyecto u organización.
    fn abrir_editor(&self, tarea: Option<Tarea>, window: &mut Window, cx: &mut Context<Self>) {
        let ambito = tarea.as_ref().map_or(self.ambito, |t| Ambito {
            organizacion_id: self.ambito.organizacion_id,
            proyecto_id: t.proyecto_id,
            equipo_id: t.equipo_id,
        });
        let estado = tarea.as_ref().map_or(EstadoTarea::Pendiente, |t| t.estado);
        let vista = cx.entity().downgrade();
        editor_tarea::abrir(
            tarea,
            ambito,
            estado,
            move |_, window, cx| {
                vista
                    .update(cx, |v, cx| {
                        cx.emit(TareasCambiadas);
                        v.cargar(window, cx);
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    fn calendario(
        &mut self,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Entity<CalendarioView> {
        if let Some((calendario, _)) = &self.calendario {
            return calendario.clone();
        }
        let ruta = self.ruta();
        let calendario = cx.new(|cx| CalendarioView::de_listado(ruta, window, cx));
        let sub = cx.subscribe_in(
            &calendario,
            window,
            |this, _, _: &TareasCambiadas, w, cx| {
                cx.emit(TareasCambiadas);
                this.recargar_sin_calendario(w, cx);
            },
        );
        self.calendario = Some((calendario.clone(), sub));
        calendario
    }

    /// El calendario ya se recargó solo: recrearlo perdería el mes que se está viendo.
    fn recargar_sin_calendario(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let calendario = self.calendario.take();
        self.cargar(window, cx);
        self.calendario = calendario;
    }

    fn lista(&self, cx: &mut Context<Self>) -> AnyElement {
        let filas: Vec<_> = self
            .tareas
            .iter()
            .map(|t| {
                let id = t.id;
                let completada = t.estado == EstadoTarea::Completada;
                let tarea = t.clone();
                h_flex()
                    .id(("tarea-vista", id as u64))
                    .px_3()
                    .py_2()
                    .gap_2()
                    .rounded(cx.theme().radius)
                    .border_1()
                    .border_color(cx.theme().border)
                    .hover(|d| d.bg(cx.theme().accent.opacity(0.4)))
                    .on_click(cx.listener(move |this, _, w, cx| {
                        this.abrir_editor(Some(tarea.clone()), w, cx)
                    }))
                    .child(
                        Checkbox::new(("completar-vista", id as u64))
                            .checked(completada)
                            .on_click(cx.listener(move |this, marcada: &bool, w, cx| {
                                let estado = if *marcada {
                                    EstadoTarea::Completada
                                } else {
                                    EstadoTarea::Pendiente
                                };
                                this.cambiar_estado(id, estado, w, cx);
                            })),
                    )
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .truncate()
                            .text_sm()
                            .when(completada, |s| {
                                s.line_through().text_color(cx.theme().muted_foreground)
                            })
                            .child(t.titulo.clone()),
                    )
                    .child(
                        h_flex()
                            .gap_3()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .children(t.fecha_vencimiento.clone())
                            .child(t.estado.etiqueta()),
                    )
            })
            .collect();
        v_flex()
            .id("lista-vista-tareas")
            .size_full()
            .overflow_y_scroll()
            .gap_1()
            .children(filas)
            .into_any_element()
    }

    fn tablero(&self, cx: &mut Context<Self>) -> AnyElement {
        let columnas = columnas_tablero(
            &self.tareas,
            |t| {
                let id = t.id;
                let tarea = t.clone();
                tarjeta(
                    t,
                    false,
                    cx.listener(move |this, _: &ClickEvent, w, cx| {
                        this.abrir_editor(Some(tarea.clone()), w, cx)
                    }),
                    {
                        let vista = cx.entity().downgrade();
                        move |estado, w, cx| {
                            vista
                                .update(cx, |v, cx| v.cambiar_estado(id, estado, w, cx))
                                .ok();
                        }
                    },
                    cx,
                )
            },
            cx,
        );
        h_flex()
            .id("tablero-vista-tareas")
            .size_full()
            .overflow_x_scroll()
            .gap_3()
            .items_start()
            .children(columnas)
            .into_any_element()
    }

    fn mover_linea(&mut self, delta: i32, cx: &mut Context<Self>) {
        self.ancla = if self.por_mes {
            let (anio, mes) = mover_mes(self.ancla.anio, self.ancla.mes, delta);
            FechaCivil { anio, mes, dia: 1 }
        } else {
            FechaCivil::desde_dias_epoch(self.ancla.dias_desde_epoch() + 7 * i64::from(delta))
        };
        cx.notify();
    }

    fn linea(&self, cx: &mut Context<Self>) -> AnyElement {
        const ANCHO_TITULO: f32 = 200.;
        let hoy = FechaCivil::hoy_local();
        let (desde, n) = rango_visible(self.ancla, self.por_mes);
        let hasta = FechaCivil::desde_dias_epoch(desde.dias_desde_epoch() + n - 1);
        let titulo = if self.por_mes {
            format!("{} {}", nombre_mes(desde.mes), desde.anio)
        } else {
            format!(
                "{} de {} – {} de {} de {}",
                desde.dia,
                nombre_mes(desde.mes).to_lowercase(),
                hasta.dia,
                nombre_mes(hasta.mes).to_lowercase(),
                hasta.anio
            )
        };
        let activas = || {
            self.tareas
                .iter()
                .filter(|t| t.estado != EstadoTarea::Cancelada)
        };
        let mut visibles: Vec<_> = activas()
            .filter_map(|t| Some((t, tramo(t, desde, n)?)))
            .collect();
        visibles.sort_by_key(|(t, _)| fechas(t));
        let sin_programar: Vec<_> = activas().filter(|t| fechas(t).is_none()).collect();

        let cabecera = h_flex()
            .border_b_1()
            .border_color(cx.theme().border)
            .text_xs()
            .text_color(cx.theme().muted_foreground)
            .child(div().w(px(ANCHO_TITULO)).px_3().py_1p5().child("Tarea"))
            .children((0..n).map(|i| {
                let dia = FechaCivil::desde_dias_epoch(desde.dias_desde_epoch() + i);
                let nombre = ["L", "M", "X", "J", "V", "S", "D"][dia.dia_semana_lunes0()];
                div()
                    .flex_1()
                    .min_w_0()
                    .text_center()
                    .when(dia == hoy, |d| {
                        d.font_semibold().text_color(cx.theme().primary)
                    })
                    .child(if self.por_mes {
                        dia.dia.to_string()
                    } else {
                        format!("{nombre} {}", dia.dia)
                    })
            }));
        let filas: Vec<_> = visibles
            .iter()
            .map(|(t, (a, dias))| {
                let tarea = (*t).clone();
                let completada = t.estado == EstadoTarea::Completada;
                let vencida = t.estado.is_abierta() && fechas(t).is_some_and(|(_, f)| f < hoy);
                let color = t.color.as_deref().map(color_hex);
                h_flex()
                    .id(("linea-tarea", t.id as u64))
                    .border_b_1()
                    .border_color(cx.theme().border)
                    .hover(|d| d.bg(cx.theme().accent.opacity(0.4)))
                    .on_click(cx.listener(move |this, _, w, cx| {
                        this.abrir_editor(Some(tarea.clone()), w, cx)
                    }))
                    .child(
                        div()
                            .w(px(ANCHO_TITULO))
                            .flex_none()
                            .px_3()
                            .py_2()
                            .text_sm()
                            .truncate()
                            .when(completada, |d| {
                                d.line_through().text_color(cx.theme().muted_foreground)
                            })
                            .child(t.titulo.clone()),
                    )
                    .child(
                        div().relative().flex_1().h_6().child(
                            div()
                                .absolute()
                                .top_0()
                                .bottom_0()
                                .left(relative(*a as f32 / n as f32))
                                .w(relative(*dias as f32 / n as f32))
                                .px_0p5()
                                .child(
                                    div()
                                        .size_full()
                                        .rounded(cx.theme().radius)
                                        .bg(match color {
                                            _ if vencida => cx.theme().danger,
                                            Some(c) => c,
                                            None => cx.theme().primary,
                                        })
                                        .when(completada, |d| d.opacity(0.4)),
                                ),
                        ),
                    )
            })
            .collect();
        let sueltas: Vec<_> = sin_programar
            .iter()
            .map(|t| {
                let tarea = (*t).clone();
                div()
                    .id(("sin-programar", t.id as u64))
                    .px_2()
                    .py_1()
                    .rounded(cx.theme().radius)
                    .text_sm()
                    .truncate()
                    .hover(|d| d.bg(cx.theme().accent.opacity(0.4)))
                    .on_click(cx.listener(move |this, _, w, cx| {
                        this.abrir_editor(Some(tarea.clone()), w, cx)
                    }))
                    .child(t.titulo.clone())
            })
            .collect();

        v_flex()
            .size_full()
            .gap_3()
            .child(
                h_flex()
                    .gap_2()
                    .child(div().flex_1().text_base().font_medium().child(titulo))
                    .child(
                        TabBar::new("zoom-linea")
                            .segmented()
                            .small()
                            .selected_index(usize::from(self.por_mes))
                            .children(["Semana", "Mes"])
                            .on_click(cx.listener(|this, i: &usize, _, cx| {
                                this.por_mes = *i == 1;
                                cx.notify();
                            })),
                    )
                    .child(
                        Button::new("linea-hoy")
                            .small()
                            .outline()
                            .label("Hoy")
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.ancla = FechaCivil::hoy_local();
                                cx.notify();
                            })),
                    )
                    .child(
                        Button::new("linea-anterior")
                            .small()
                            .outline()
                            .icon(IconName::ChevronLeft)
                            .tooltip("Anterior")
                            .on_click(cx.listener(|this, _, _, cx| this.mover_linea(-1, cx))),
                    )
                    .child(
                        Button::new("linea-siguiente")
                            .small()
                            .outline()
                            .icon(IconName::ChevronRight)
                            .tooltip("Siguiente")
                            .on_click(cx.listener(|this, _, _, cx| this.mover_linea(1, cx))),
                    ),
            )
            .child(
                h_flex()
                    .flex_1()
                    .min_h_0()
                    .items_start()
                    .gap_3()
                    .child(
                        v_flex()
                            .id("linea-tareas")
                            .flex_1()
                            .min_w_0()
                            .max_h_full()
                            .overflow_y_scroll()
                            .rounded(cx.theme().radius)
                            .border_1()
                            .border_color(cx.theme().border)
                            .child(cabecera)
                            .map(|d| {
                                if filas.is_empty() {
                                    d.child(
                                        div()
                                            .py_8()
                                            .text_center()
                                            .text_sm()
                                            .text_color(cx.theme().muted_foreground)
                                            .child("Ninguna tarea con fechas en este periodo."),
                                    )
                                } else {
                                    d.children(filas)
                                }
                            }),
                    )
                    .when(!sueltas.is_empty(), |d| {
                        d.child(
                            v_flex()
                                .id("tareas-sin-programar")
                                .w(px(220.))
                                .flex_none()
                                .max_h_full()
                                .overflow_y_scroll()
                                .p_2()
                                .gap_px()
                                .rounded(cx.theme().radius)
                                .border_1()
                                .border_color(cx.theme().border)
                                .child(
                                    div()
                                        .px_2()
                                        .pb_1()
                                        .text_sm()
                                        .font_medium()
                                        .child(format!("Sin programar · {}", sueltas.len())),
                                )
                                .children(sueltas),
                        )
                    }),
            )
            .into_any_element()
    }
}

impl Render for VistasTareas {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let indice = VISTAS
            .iter()
            .position(|(v, _)| *v == self.vista)
            .unwrap_or(0);
        let recortada = self.total > self.tareas.len() as i64;
        let centrado = |hijo: AnyElement| {
            div()
                .py_8()
                .flex()
                .justify_center()
                .text_sm()
                .text_color(cx.theme().muted_foreground)
                .child(hijo)
                .into_any_element()
        };
        let cuerpo = match (&self.error, self.cargando, self.tareas.is_empty()) {
            (Some(e), _, _) => Alert::error("error-vista-tareas", e.clone()).into_any_element(),
            (None, true, true) => centrado(Spinner::new().into_any_element()),
            (None, false, true) => centrado("Aún no hay tareas.".into_any_element()),
            _ => match self.vista {
                Vista::Lista => self.lista(cx),
                Vista::Tablero => self.tablero(cx),
                Vista::Calendario => self.calendario(window, cx).into_any_element(),
                Vista::Linea => self.linea(cx),
            },
        };
        v_flex()
            .size_full()
            .gap_3()
            .child(
                h_flex()
                    .gap_2()
                    .child(
                        TabBar::new("vistas-tareas")
                            .segmented()
                            .small()
                            .selected_index(indice)
                            .children(VISTAS.map(|(_, etiqueta)| etiqueta))
                            .on_click(cx.listener(|this, i: &usize, _, cx| {
                                this.cambiar_vista(VISTAS[*i].0, cx)
                            })),
                    )
                    .child(div().flex_1())
                    .child(
                        Button::new("nueva-tarea-vista")
                            .small()
                            .icon(IconName::Plus)
                            .label("Nueva tarea")
                            .on_click(cx.listener(|this, _, w, cx| this.abrir_editor(None, w, cx))),
                    ),
            )
            .when(recortada, |d| {
                d.child(
                    div()
                        .text_xs()
                        .text_color(cx.theme().muted_foreground)
                        .child(format!(
                            "Se muestran {} de {} tareas. Busca el resto con «Ir a…».",
                            self.tareas.len(),
                            self.total
                        )),
                )
            })
            .child(div().flex_1().min_h_0().child(cuerpo))
    }
}

#[cfg(test)]
mod tests {
    use super::{FechaCivil, Tarea, rango_visible, tramo};

    fn tarea(inicio: Option<&str>, vence: Option<&str>) -> Tarea {
        serde_json::from_value(serde_json::json!({
            "id": 1, "titulo": "t", "contenido": "", "estado": "pendiente", "prioridad": "media",
            "fechaInicio": inicio, "fechaVencimiento": vence, "color": null,
            "organizacionId": 1, "proyectoId": 2, "subtareas": [], "bloqueada": false
        }))
        .unwrap()
    }

    #[test]
    fn la_semana_va_de_lunes_a_domingo_y_el_mes_entero() {
        let ancla = FechaCivil::parsear("2026-12-22").unwrap();
        let (desde, dias) = rango_visible(ancla, false);
        assert_eq!((desde.formatear().as_str(), dias), ("2026-12-21", 7));
        let (desde, dias) = rango_visible(ancla, true);
        assert_eq!((desde.formatear().as_str(), dias), ("2026-12-01", 31));
    }

    #[test]
    fn la_barra_se_recorta_al_rango_visible() {
        let desde = FechaCivil::parsear("2026-12-21").unwrap();
        let caso = |i, v| tramo(&tarea(i, v), desde, 7);
        assert_eq!(caso(Some("2026-12-22"), Some("2026-12-24")), Some((1, 3)));
        assert_eq!(caso(Some("2026-12-01"), Some("2027-01-15")), Some((0, 7)));
        // Con una sola fecha dura ese día.
        assert_eq!(caso(None, Some("2026-12-27")), Some((6, 1)));
        assert_eq!(caso(Some("2026-12-28"), None), None);
        assert_eq!(caso(None, None), None);
    }
}
