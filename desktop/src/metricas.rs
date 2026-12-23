//! Métricas de tareas (`GET /tareas/metricas`): las de una organización, con filtros por
//! proyecto, equipo y persona, o las propias («Mis métricas»).

use std::collections::HashMap;

use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    alert::Alert,
    button::Button,
    menu::{DropdownMenu as _, PopupMenuItem},
    progress::Progress,
    spinner::Spinner,
    tooltip::Tooltip,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde::Deserialize;

use crate::calendario::FechaCivil;
use crate::eventos::{Recurso, al_cambiar};
use crate::modelos::{Organizacion, Pagina, Proyecto};

const SEMANAS_POR_DEFECTO: i64 = 12;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Metricas {
    entregas: Entregas,
    personas: Vec<Persona>,
    tiempos: Tiempos,
    salud: Salud,
    /// Solo los días con datos.
    actividad: Vec<Dia>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entregas {
    /// Solo las semanas (su lunes) con datos.
    por_semana: Vec<Semana>,
    por_proyecto: Vec<DeProyecto>,
    por_organizacion: Vec<DeOrganizacion>,
}

#[derive(Deserialize)]
struct Semana {
    semana: String,
    completadas: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeProyecto {
    proyecto_id: Option<i64>,
    completadas: i64,
    ciclo_horas: Option<f64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeOrganizacion {
    organizacion_id: Option<i64>,
    completadas: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Persona {
    usuario_id: i64,
    completadas: i64,
    abiertas: i64,
    ciclo_horas: Option<f64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Tiempos {
    ciclo_horas: Option<f64>,
    revision_horas: Option<f64>,
    /// Proporción (0–1) entregada antes de su vencimiento.
    a_tiempo: Option<f64>,
    con_vencimiento: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Salud {
    abiertas: i64,
    vencidas: i64,
    bloqueadas: i64,
    sin_responsable: i64,
    estancadas: i64,
}

#[derive(Deserialize)]
struct Dia {
    dia: String,
    completadas: i64,
}

/// Primer y último día del periodo, ambos incluidos.
type Rango = (FechaCivil, FechaCivil);

/// Las últimas `semanas` hasta `hoy`, como en la web.
fn periodo(semanas: i64, hoy: FechaCivil) -> Rango {
    let desde = FechaCivil::desde_dias_epoch(hoy.dias_desde_epoch() - (semanas * 7 - 1));
    (desde, hoy)
}

/// Lunes de cada semana del periodo.
fn semanas_de((desde, hasta): Rango) -> Vec<FechaCivil> {
    let lunes = desde.dias_desde_epoch() - desde.dia_semana_lunes0() as i64;
    (lunes..=hasta.dias_desde_epoch())
        .step_by(7)
        .map(FechaCivil::desde_dias_epoch)
        .collect()
}

/// «5 h» o, desde 2 días, «3,5 d»; `None` = «—».
fn formatear_horas(horas: Option<f64>) -> String {
    match horas {
        None => "—".into(),
        Some(h) if h < 48. => format!("{h:.0} h"),
        Some(h) => {
            let dias = format!("{:.1}", h / 24.);
            format!("{} d", dias.trim_end_matches(".0").replace('.', ","))
        }
    }
}

/// Lo que ya tiene cargado la organización y necesita el panel.
#[derive(Default)]
pub struct Contexto {
    pub proyectos: Vec<Proyecto>,
    pub equipos: Vec<(i64, String)>,
    pub miembros: Vec<(i64, String)>,
}

pub struct MetricasView {
    /// `None` = «Mis métricas».
    organizacion_id: Option<i64>,
    contexto: Contexto,
    /// Solo en «Mis métricas»: organizaciones con entregas y sus proyectos.
    organizaciones: HashMap<i64, String>,
    semanas: Option<i64>,
    proyecto_id: Option<i64>,
    equipo_id: Option<i64>,
    responsable_id: Option<i64>,
    metricas: Option<Metricas>,
    rango: Rango,
    cargando: bool,
    error: Option<SharedString>,
    /// Descarta la respuesta de un filtro anterior.
    revision: u64,
    _cambios: Subscription,
}

impl MetricasView {
    pub fn new(
        organizacion_id: Option<i64>,
        contexto: Contexto,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let mut vista = Self {
            organizacion_id,
            contexto,
            organizaciones: HashMap::new(),
            semanas: None,
            proyecto_id: None,
            equipo_id: None,
            responsable_id: None,
            metricas: None,
            rango: periodo(SEMANAS_POR_DEFECTO, FechaCivil::hoy_local()),
            cargando: false,
            error: None,
            revision: 0,
            _cambios: al_cambiar(Recurso::Tareas, window, cx, Self::refrescar),
        };
        vista.cargar(window, cx);
        vista
    }

    pub fn cargar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.pedir(false, window, cx);
    }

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

        let rango = periodo(
            self.semanas.unwrap_or(SEMANAS_POR_DEFECTO),
            FechaCivil::hoy_local(),
        );
        let mut ruta = format!(
            "/tareas/metricas?desde={}&hasta={}",
            rango.0.formatear(),
            rango.1.formatear()
        );
        for (clave, valor) in [
            ("organizacionId", self.organizacion_id),
            ("proyectoId", self.proyecto_id),
            ("equipoId", self.equipo_id),
            ("responsableId", self.responsable_id),
        ] {
            if let Some(id) = valor {
                ruta.push_str(&format!("&{clave}={id}"));
            }
        }
        let personales = self.organizacion_id.is_none();
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    let metricas = api.get::<Metricas>(&ruta)?;
                    let ids: Vec<i64> = metricas
                        .entregas
                        .por_organizacion
                        .iter()
                        .filter_map(|o| o.organizacion_id)
                        .collect();
                    // Son solo nombres: si no cargan, el panel usa uno genérico.
                    let nombres = (personales && !ids.is_empty()).then(|| {
                        let orgs = api
                            .get::<Pagina<Organizacion>>("/organizaciones?limite=50")
                            .map(|p| p.datos)
                            .unwrap_or_default();
                        let proyectos: Vec<Proyecto> = ids
                            .iter()
                            .flat_map(|id| {
                                api.get::<Vec<Proyecto>>(&format!("/organizaciones/{id}/proyectos"))
                                    .unwrap_or_default()
                            })
                            .collect();
                        (orgs, proyectos)
                    });
                    Ok::<_, crate::api::ErrorApi>((metricas, nombres))
                })
                .await;
            this.update(cx, |this, cx| {
                if this.revision != revision {
                    return;
                }
                this.cargando = false;
                match r {
                    Ok((metricas, nombres)) => {
                        this.error = None;
                        this.metricas = Some(metricas);
                        this.rango = rango;
                        if let Some((orgs, proyectos)) = nombres {
                            this.organizaciones =
                                orgs.into_iter().map(|o| (o.id, o.nombre)).collect();
                            this.contexto.proyectos = proyectos;
                        }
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

    /// Desplegable de un filtro; la primera opción (`None`) es `todos`.
    fn filtro(
        &self,
        id: &'static str,
        todos: &'static str,
        opciones: Vec<(i64, String)>,
        valor: Option<i64>,
        asignar: fn(&mut Self, Option<i64>),
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        let etiqueta = opciones
            .iter()
            .find(|(id, _)| Some(*id) == valor)
            .map_or(todos.to_string(), |(_, n)| n.clone());
        let vista = cx.entity().downgrade();
        Button::new(id)
            .outline()
            .small()
            .label(etiqueta)
            .dropdown_caret(true)
            .dropdown_menu(move |menu, _, _| {
                std::iter::once((None, todos.to_string()))
                    .chain(opciones.iter().map(|(id, n)| (Some(*id), n.clone())))
                    .fold(
                        menu.max_h(px(360.)).scrollable(true),
                        |menu, (opcion, nombre)| {
                            let vista = vista.clone();
                            menu.item(
                                PopupMenuItem::new(nombre)
                                    .checked(opcion == valor)
                                    .on_click(move |_, window, cx| {
                                        vista
                                            .update(cx, |v, cx| {
                                                asignar(v, opcion);
                                                v.cargar(window, cx);
                                            })
                                            .ok();
                                    }),
                            )
                        },
                    )
            })
    }

    fn filtros(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let periodos = [
            (4, "Últimas 4 semanas"),
            (26, "Últimos 6 meses"),
            (52, "Último año"),
        ]
        .map(|(n, e)| (n, e.to_string()));
        h_flex()
            .flex_wrap()
            .gap_2()
            .child(self.filtro(
                "metricas-periodo",
                "Últimas 12 semanas",
                periodos.to_vec(),
                self.semanas,
                |v, x| v.semanas = x,
                cx,
            ))
            .when(self.organizacion_id.is_some(), |d| {
                let proyectos = self.contexto.proyectos.iter();
                d.child(self.filtro(
                    "metricas-proyecto",
                    "Todos los proyectos",
                    proyectos.map(|p| (p.id, p.nombre.clone())).collect(),
                    self.proyecto_id,
                    |v, x| v.proyecto_id = x,
                    cx,
                ))
                .child(self.filtro(
                    "metricas-equipo",
                    "Todos los equipos",
                    self.contexto.equipos.clone(),
                    self.equipo_id,
                    |v, x| v.equipo_id = x,
                    cx,
                ))
                .child(self.filtro(
                    "metricas-persona",
                    "Todas las personas",
                    self.contexto.miembros.clone(),
                    self.responsable_id,
                    |v, x| v.responsable_id = x,
                    cx,
                ))
            })
            .when(self.cargando, |d| d.child(Spinner::new().small()))
    }

    fn panel(&self, m: &Metricas, cx: &App) -> impl IntoElement {
        let total: i64 = m
            .entregas
            .por_organizacion
            .iter()
            .map(|o| o.completadas)
            .sum();
        let nombre_proyecto = |id: Option<i64>| match id {
            None => "Sin proyecto".to_string(),
            Some(id) => self
                .contexto
                .proyectos
                .iter()
                .find(|p| p.id == id)
                .map_or("Proyecto".into(), |p| p.nombre.clone()),
        };
        let por_proyecto = m.entregas.por_proyecto.iter().map(|p| {
            let extra = format!("{} · {}", p.completadas, formatear_horas(p.ciclo_horas));
            (nombre_proyecto(p.proyecto_id), p.completadas, extra)
        });
        let por_organizacion = m.entregas.por_organizacion.iter().map(|o| {
            let nombre = match o.organizacion_id {
                None => "Personales".to_string(),
                Some(id) => self
                    .organizaciones
                    .get(&id)
                    .cloned()
                    .unwrap_or_else(|| "Organización".into()),
            };
            (nombre, o.completadas, o.completadas.to_string())
        });
        let avance = self
            .contexto
            .proyectos
            .iter()
            .filter(|p| self.proyecto_id.is_none_or(|id| id == p.id));

        v_flex()
            .gap_4()
            .child(
                tarjeta("Entregas", cx)
                    .child(subtitulo(
                        format!("Completadas por semana · {total} en el periodo"),
                        cx,
                    ))
                    .child(barras_semana(&m.entregas.por_semana, self.rango, cx))
                    .child(
                        h_flex()
                            .items_start()
                            .gap_6()
                            .child(
                                v_flex()
                                    .flex_1()
                                    .min_w_0()
                                    .gap_3()
                                    .child(subtitulo("Por proyecto · ciclo promedio", cx))
                                    .child(barras("proyecto", por_proyecto.collect(), cx)),
                            )
                            .child(if self.organizacion_id.is_none() {
                                v_flex()
                                    .flex_1()
                                    .min_w_0()
                                    .gap_3()
                                    .child(subtitulo("Por organización", cx))
                                    .child(barras("organizacion", por_organizacion.collect(), cx))
                            } else {
                                v_flex()
                                    .flex_1()
                                    .min_w_0()
                                    .gap_3()
                                    .child(subtitulo("Avance de cada proyecto", cx))
                                    .children(avance.map(|p| {
                                        fila_barra(
                                            ("avance", p.id as u64),
                                            p.nombre.clone(),
                                            format!(
                                                "{} de {}",
                                                p.progreso.completadas, p.progreso.tareas
                                            ),
                                            p.progreso.porcentaje(),
                                            cx,
                                        )
                                    }))
                            }),
                    ),
            )
            .when(self.organizacion_id.is_some(), |d| {
                d.child(self.personas(&m.personas, cx))
            })
            .child(
                tarjeta("Tiempos", cx).child(
                    h_flex()
                        .items_stretch()
                        .gap_3()
                        .child(cifra(
                            formatear_horas(m.tiempos.ciclo_horas),
                            "Ciclo promedio",
                            "De empezada a completada".into(),
                            false,
                            cx,
                        ))
                        .child(cifra(
                            formatear_horas(m.tiempos.revision_horas),
                            "Tiempo en revisión",
                            "Última revisión hasta completarse".into(),
                            false,
                            cx,
                        ))
                        .child(cifra(
                            m.tiempos
                                .a_tiempo
                                .map_or("—".into(), |p| format!("{:.0} %", p * 100.)),
                            "Entregadas a tiempo",
                            format!("De {} con vencimiento", m.tiempos.con_vencimiento),
                            false,
                            cx,
                        )),
                ),
            )
            .child(
                tarjeta("Salud", cx)
                    .child(subtitulo(format!("De {} abiertas", m.salud.abiertas), cx))
                    .child(
                        h_flex()
                            .items_stretch()
                            .gap_3()
                            .child(cifra(
                                m.salud.vencidas.to_string(),
                                "Vencidas",
                                String::new(),
                                m.salud.vencidas > 0,
                                cx,
                            ))
                            .child(cifra(
                                m.salud.bloqueadas.to_string(),
                                "Bloqueadas",
                                String::new(),
                                false,
                                cx,
                            ))
                            .child(cifra(
                                m.salud.sin_responsable.to_string(),
                                "Sin responsable",
                                String::new(),
                                false,
                                cx,
                            ))
                            .child(cifra(
                                m.salud.estancadas.to_string(),
                                "Estancadas",
                                "Sin cambios en 14 días".into(),
                                false,
                                cx,
                            )),
                    )
                    .child(subtitulo("Actividad: completadas por día", cx))
                    .child(mapa_actividad(&m.actividad, self.rango, cx)),
            )
    }

    fn personas(&self, personas: &[Persona], cx: &App) -> impl IntoElement {
        let mut orden: Vec<_> = personas.iter().collect();
        orden.sort_by_key(|p| -p.completadas);
        let columna = |texto: String| div().w(px(110.)).text_right().child(texto);
        tarjeta("Personas", cx).map(|d| {
            if orden.is_empty() {
                return d.child(subtitulo(
                    "Nadie tiene tareas asignadas en este filtro.",
                    cx,
                ));
            }
            d.child(
                h_flex()
                    .text_xs()
                    .text_color(cx.theme().muted_foreground)
                    .child(div().flex_1().child("Integrante"))
                    .children(["Completadas", "Carga abierta", "Ciclo"].map(|t| columna(t.into()))),
            )
            .children(orden.into_iter().map(|p| {
                let nombre = self
                    .contexto
                    .miembros
                    .iter()
                    .find(|(id, _)| *id == p.usuario_id)
                    .map_or("Antiguo miembro".into(), |(_, n)| n.clone());
                h_flex()
                    .text_sm()
                    .child(div().flex_1().min_w_0().truncate().child(nombre))
                    .child(columna(p.completadas.to_string()))
                    .child(columna(p.abiertas.to_string()))
                    .child(columna(formatear_horas(p.ciclo_horas)))
            }))
        })
    }
}

impl Render for MetricasView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        v_flex()
            .id("metricas")
            .size_full()
            .overflow_y_scroll()
            .p_6()
            .gap_4()
            .when(self.organizacion_id.is_none(), |d| {
                d.child(div().text_xl().font_semibold().child("Mis métricas"))
            })
            .child(self.filtros(cx))
            .map(|d| match (&self.error, &self.metricas) {
                (Some(e), _) => d.child(Alert::error("error-metricas", e.clone())),
                (None, Some(m)) => d.child(self.panel(m, cx)),
                (None, None) => d.child(div().py_8().flex().justify_center().child(Spinner::new())),
            })
    }
}

/// Bloque con borde y título, para el resumen y las métricas.
pub(crate) fn tarjeta(titulo: &'static str, cx: &App) -> Div {
    v_flex()
        .p_4()
        .gap_3()
        .rounded(cx.theme().radius)
        .border_1()
        .border_color(cx.theme().border)
        .child(div().text_base().font_semibold().child(titulo))
}

fn subtitulo(texto: impl Into<SharedString>, cx: &App) -> impl IntoElement {
    div()
        .text_xs()
        .text_color(cx.theme().muted_foreground)
        .child(texto.into())
}

/// Número destacado; `alerta` lo marca en rojo.
pub(crate) fn cifra(
    valor: String,
    etiqueta: &'static str,
    detalle: String,
    alerta: bool,
    cx: &App,
) -> impl IntoElement {
    v_flex()
        .flex_1()
        .p_3()
        .gap_0p5()
        .rounded(cx.theme().radius)
        .border_1()
        .border_color(cx.theme().border)
        .child(
            div()
                .text_xl()
                .font_semibold()
                .when(alerta, |d| d.text_color(cx.theme().danger))
                .child(valor),
        )
        .child(div().text_sm().child(etiqueta))
        .when(!detalle.is_empty(), |d| d.child(subtitulo(detalle, cx)))
}

fn fila_barra(
    id: impl Into<ElementId>,
    nombre: String,
    valor: String,
    porcentaje: f32,
    cx: &App,
) -> impl IntoElement {
    v_flex()
        .gap_1()
        .child(
            h_flex()
                .gap_2()
                .text_sm()
                .child(div().flex_1().min_w_0().truncate().child(nombre))
                .child(
                    div()
                        .text_xs()
                        .text_color(cx.theme().muted_foreground)
                        .child(valor),
                ),
        )
        .child(Progress::new(id).xsmall().value(porcentaje))
}

/// Barras horizontales de mayor a menor: nombre, valor y texto del valor.
fn barras(
    grupo: &'static str,
    mut filas: Vec<(String, i64, String)>,
    cx: &App,
) -> impl IntoElement {
    filas.sort_by_key(|f| -f.1);
    let max = filas.first().map_or(1, |f| f.1.max(1)) as f32;
    v_flex().gap_3().map(|d| {
        if filas.is_empty() {
            return d.child(subtitulo("Nada completado en el periodo.", cx));
        }
        d.children(
            filas
                .into_iter()
                .enumerate()
                .map(|(i, (nombre, n, texto))| {
                    fila_barra((grupo, i), nombre, texto, n as f32 / max * 100., cx)
                }),
        )
    })
}

fn barras_semana(datos: &[Semana], rango: Rango, cx: &App) -> impl IntoElement {
    const ALTO: f32 = 110.;
    let cuentas: HashMap<&str, i64> = datos
        .iter()
        .map(|s| (s.semana.as_str(), s.completadas))
        .collect();
    let max = datos
        .iter()
        .map(|s| s.completadas)
        .max()
        .unwrap_or(0)
        .max(1) as f32;
    let semanas = semanas_de(rango);
    // Con más de 14 semanas, los números y las fechas se pisarían.
    let cada = semanas.len().div_ceil(14);
    h_flex()
        .items_end()
        .gap_1()
        .children(semanas.into_iter().enumerate().map(|(i, lunes)| {
            let n = cuentas
                .get(lunes.formatear().as_str())
                .copied()
                .unwrap_or(0);
            let fecha = format!("{}/{}", lunes.dia, lunes.mes);
            let ayuda = format!("Semana del {fecha}: {n} completadas");
            v_flex()
                .id(("semana", lunes.clave_id()))
                .flex_1()
                .min_w_0()
                .items_center()
                .gap_1()
                .text_xs()
                .text_color(cx.theme().muted_foreground)
                .tooltip(move |w, cx| Tooltip::new(ayuda.clone()).build(w, cx))
                .when(cada == 1 && n > 0, |d| d.child(n.to_string()))
                .child(
                    div()
                        .w_full()
                        .h(px((ALTO * n as f32 / max).max(2.)))
                        .rounded_t(cx.theme().radius / 2.)
                        .bg(if n > 0 {
                            cx.theme().primary
                        } else {
                            cx.theme().muted
                        }),
                )
                .child(
                    div()
                        .h_4()
                        .whitespace_nowrap()
                        .when(i % cada == 0, |d| d.child(fecha)),
                )
        }))
}

/// Completadas por día: columnas = semanas, filas = lunes a domingo.
fn mapa_actividad(datos: &[Dia], rango: Rango, cx: &App) -> impl IntoElement {
    let cuentas: HashMap<&str, i64> = datos
        .iter()
        .map(|d| (d.dia.as_str(), d.completadas))
        .collect();
    h_flex()
        .id("mapa-actividad")
        .overflow_x_scroll()
        .gap_1()
        .children(semanas_de(rango).into_iter().map(|lunes| {
            let inicio = lunes.dias_desde_epoch();
            v_flex().gap_1().children((0..7).map(|i| {
                let dia = FechaCivil::desde_dias_epoch(inicio + i);
                let celda = div()
                    .id(("dia-actividad", dia.clave_id()))
                    .size_3()
                    .flex_none()
                    .rounded_xs();
                if dia < rango.0 || dia > rango.1 {
                    return celda;
                }
                let clave = dia.formatear();
                let n = cuentas.get(clave.as_str()).copied().unwrap_or(0);
                let ayuda = format!("{clave}: {n} completadas");
                celda
                    .bg(match n {
                        0 => cx.theme().muted,
                        1 => cx.theme().primary.opacity(0.3),
                        2..=3 => cx.theme().primary.opacity(0.55),
                        4..=6 => cx.theme().primary.opacity(0.8),
                        _ => cx.theme().primary,
                    })
                    .tooltip(move |w, cx| Tooltip::new(ayuda.clone()).build(w, cx))
            }))
        }))
}

#[cfg(test)]
mod tests {
    use super::{FechaCivil, Metricas, formatear_horas, periodo, semanas_de};

    #[test]
    fn el_periodo_incluye_hoy_y_las_semanas_van_de_lunes_en_lunes() {
        let hoy = FechaCivil::parsear("2026-12-22").unwrap();
        let rango = periodo(4, hoy);
        assert_eq!(rango.0.formatear(), "2026-11-25");
        let semanas: Vec<_> = semanas_de(rango).iter().map(|s| s.formatear()).collect();
        assert_eq!(semanas.first().unwrap(), "2026-11-23");
        assert_eq!(semanas.last().unwrap(), "2026-12-21");
        assert_eq!(semanas.len(), 5);
    }

    #[test]
    fn las_horas_pasan_a_dias_desde_48() {
        assert_eq!(formatear_horas(None), "—");
        assert_eq!(formatear_horas(Some(47.4)), "47 h");
        assert_eq!(formatear_horas(Some(48.)), "2 d");
        assert_eq!(formatear_horas(Some(240.)), "10 d");
        assert_eq!(formatear_horas(Some(84.)), "3,5 d");
    }

    #[test]
    fn decodifica_metricas_del_backend() {
        let m: Metricas = serde_json::from_value(serde_json::json!({
            "entregas": {
                "porSemana": [{ "semana": "2026-12-21", "completadas": 4 }],
                "porProyecto": [{ "proyectoId": null, "completadas": 4, "cicloHoras": null }],
                "porOrganizacion": [{ "organizacionId": 1, "completadas": 4 }]
            },
            "personas": [{ "usuarioId": 7, "completadas": 4, "abiertas": 1, "cicloHoras": 12.5 }],
            "tiempos": { "cicloHoras": 12.5, "revisionHoras": null, "aTiempo": 0.8, "conVencimiento": 5 },
            "salud": { "abiertas": 6, "vencidas": 2, "bloqueadas": 1, "sinResponsable": 0, "estancadas": 1 },
            "actividad": [{ "dia": "2026-12-22", "completadas": 4 }]
        }))
        .unwrap();
        assert_eq!(m.entregas.por_proyecto[0].proyecto_id, None);
        assert_eq!(m.personas[0].ciclo_horas, Some(12.5));
        assert_eq!(m.salud.sin_responsable, 0);
    }
}
