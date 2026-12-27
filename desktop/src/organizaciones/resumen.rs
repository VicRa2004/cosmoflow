//! Portada de una organización: cifras, proyectos fijados y actividad reciente.

use gpui_kit::component::*;
use gpui_kit::component::{ActiveTheme, progress::Progress};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;

use crate::conversacion_tarea::{describir, fecha_local, insignia_origen};
use crate::metricas::{cifra, tarjeta};
use crate::modelos::Proyecto;

use super::OrganizacionesView;
use super::datos::{MAX_FIJADOS, parsear_color_hex};

pub fn render_resumen(
    vista: &OrganizacionesView,
    cx: &mut Context<OrganizacionesView>,
) -> AnyElement {
    let cifras = [
        (vista.miembros.len(), "Miembros"),
        (vista.equipos.len(), "Equipos"),
        (vista.proyectos.len(), "Proyectos"),
    ];
    let fijados: Vec<_> = vista
        .proyectos_fijados()
        .into_iter()
        .map(|p| fila_fijado(p, cx).into_any_element())
        .collect();
    let nota = |texto: String, cx: &App| {
        div()
            .text_sm()
            .text_color(cx.theme().muted_foreground)
            .child(texto)
    };

    v_flex()
        .id("tab-resumen-org")
        .size_full()
        .overflow_y_scroll()
        .p_6()
        .gap_4()
        .child(
            h_flex()
                .gap_3()
                .children(cifras.map(|(n, e)| cifra(n.to_string(), e, String::new(), false, cx))),
        )
        .child(tarjeta("Proyectos fijados", cx).map(|d| {
            if fijados.is_empty() {
                d.child(nota(
                    format!(
                        "Fija hasta {MAX_FIJADOS} proyectos con la estrella para verlos aquí y en el menú lateral."
                    ),
                    cx,
                ))
            } else {
                d.children(fijados)
            }
        }))
        .child(
            tarjeta("Actividad reciente", cx).map(|d| match &vista.actividad {
                None => d.child(nota("No se pudo cargar la actividad.".into(), cx)),
                Some(p) if p.datos.is_empty() => {
                    d.child(nota("Aún no hay actividad.".into(), cx))
                }
                Some(p) => d.children(p.datos.iter().map(|a| {
                    let tarea_id = a.tarea_id();
                    let titulo = tarea_id
                        .and_then(|id| p.tareas.get(&id.to_string()).cloned())
                        .unwrap_or_else(|| "Tarea".into());
                    v_flex()
                        .id(("actividad-org", a.id as u64))
                        .px_2()
                        .py_1()
                        .rounded(cx.theme().radius)
                        .hover(|d| d.bg(cx.theme().accent.opacity(0.4)))
                        .when_some(tarea_id, |d, id| {
                            d.on_click(cx.listener(move |this, _, w, cx| {
                                this.abrir_tarea(id, w, cx)
                            }))
                        })
                        .child(div().text_sm().truncate().child(titulo))
                        .child(
                            h_flex()
                                .flex_wrap()
                                .gap_1p5()
                                .text_xs()
                                .text_color(cx.theme().muted_foreground)
                                .child(describir(a, &p.nombres))
                                .when_some(
                                    insignia_origen(
                                        a.token_personal_id,
                                        a.cliente_nombre.as_deref(),
                                        cx,
                                    ),
                                    |d, insignia| d.child(insignia),
                                )
                                .child(format!("· {}", fecha_local(&a.ocurrido_en))),
                        )
                })),
            }),
        )
        .into_any_element()
}

fn fila_fijado(p: &Proyecto, cx: &mut Context<OrganizacionesView>) -> impl IntoElement {
    let id = p.id;
    let color = parsear_color_hex(p.color.as_deref())
        .map(Into::into)
        .unwrap_or(cx.theme().primary);
    v_flex()
        .id(("fijado", id as u64))
        .px_2()
        .py_1p5()
        .gap_1p5()
        .rounded(cx.theme().radius)
        .hover(|d| d.bg(cx.theme().accent.opacity(0.4)))
        .on_click(cx.listener(move |this, _, _, cx| this.abrir_proyecto(id, cx)))
        .child(
            h_flex()
                .gap_2()
                .child(div().size_2().flex_none().rounded_full().bg(color))
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .truncate()
                        .text_sm()
                        .font_medium()
                        .child(p.nombre.clone()),
                )
                .child(
                    div()
                        .text_xs()
                        .text_color(cx.theme().muted_foreground)
                        .child(format!(
                            "{} de {}",
                            p.progreso.completadas, p.progreso.tareas
                        )),
                ),
        )
        .child(
            Progress::new(("prog-fijado", id as u64))
                .xsmall()
                .value(p.progreso.porcentaje())
                .color(color),
        )
}
