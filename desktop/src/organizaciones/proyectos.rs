//! Pestaña de proyectos y página de cada proyecto dentro de una organización.

use gpui_kit::assets::IconName;
use gpui_kit::component::ActiveTheme;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::progress::Progress;
use gpui_kit::component::*;
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;

use crate::editor_tarea::Ambito;
use crate::modelos::{EstadoProyecto, Organizacion, Proyecto};

use super::OrganizacionesView;
use super::datos::parsear_color_hex;
use super::formularios::abrir_dialogo_proyecto;
use super::releases::ReleasesView;

pub fn render_proyectos(
    vista: &OrganizacionesView,
    org: &Organizacion,
    cx: &mut Context<OrganizacionesView>,
) -> AnyElement {
    let filtrados: Vec<&Proyecto> = match vista.filtro_estado_proyecto {
        None => vista.proyectos.iter().collect(),
        Some(est) => vista.proyectos.iter().filter(|p| p.estado == est).collect(),
    };
    let mut filas = Vec::with_capacity(filtrados.len());
    for p in filtrados {
        filas.push(fila_proyecto(vista, p, cx).into_any_element());
    }
    let puede_crear = org.puede("proyectos:crear");

    v_flex()
        .size_full()
        .p_6()
        .gap_4()
        .child(
            h_flex()
                .gap_2()
                .justify_between()
                .child(
                    h_flex()
                        .gap_1p5()
                        .child(
                            Button::new("proy-filtro-todos")
                                .small()
                                .label("Todos")
                                .when(vista.filtro_estado_proyecto.is_none(), |b| b.primary())
                                .when(vista.filtro_estado_proyecto.is_some(), |b| b.outline())
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.filtro_estado_proyecto = None;
                                    cx.notify();
                                })),
                        )
                        .children(EstadoProyecto::TODOS.map(|est| {
                            let sel = vista.filtro_estado_proyecto == Some(est);
                            Button::new(("proy-filtro", est as u64))
                                .small()
                                .label(est.etiqueta())
                                .when(sel, |b| b.primary())
                                .when(!sel, |b| b.outline())
                                .on_click(cx.listener(move |this, _, _, cx| {
                                    this.filtro_estado_proyecto = Some(est);
                                    cx.notify();
                                }))
                        })),
                )
                .when(puede_crear, |d| {
                    let org_id = org.id;
                    let equipos = vista.equipos.clone();
                    let miembros = vista.miembros.clone();
                    d.child(
                        Button::new("nuevo-proyecto")
                            .small()
                            .icon(IconName::Plus)
                            .label("Nuevo proyecto")
                            .on_click(cx.listener(move |_, _, w, cx| {
                                let weak = cx.entity().downgrade();
                                abrir_dialogo_proyecto(
                                    org_id,
                                    None,
                                    equipos.clone(),
                                    miembros.clone(),
                                    weak,
                                    w,
                                    cx,
                                );
                            })),
                    )
                }),
        )
        .child(
            v_flex()
                .id("lista-proyectos-org")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .gap_2()
                .map(|d| {
                    if filas.is_empty() {
                        d.child(
                            div()
                                .py_8()
                                .text_sm()
                                .text_color(cx.theme().muted_foreground)
                                .child("No hay proyectos que coincidan con el filtro."),
                        )
                    } else {
                        d.children(filas)
                    }
                }),
        )
        .into_any_element()
}

fn fila_proyecto(
    vista: &OrganizacionesView,
    p: &Proyecto,
    cx: &mut Context<OrganizacionesView>,
) -> impl IntoElement {
    let pid = p.id;
    let color = parsear_color_hex(p.color.as_deref())
        .map(Into::into)
        .unwrap_or(cx.theme().primary);
    v_flex()
        .id(("proyecto-org", pid as u64))
        .p_3()
        .gap_2()
        .rounded(cx.theme().radius)
        .border_1()
        .border_color(cx.theme().border)
        .hover(|d| d.bg(cx.theme().accent.opacity(0.4)))
        .on_click(cx.listener(move |this, _, _, cx| this.abrir_proyecto(pid, cx)))
        .child(
            h_flex()
                .gap_2p5()
                .child(Icon::new(IconName::Folder).text_color(color))
                .child(
                    v_flex()
                        .flex_1()
                        .min_w_0()
                        .gap_0p5()
                        .child(
                            div()
                                .text_sm()
                                .font_medium()
                                .truncate()
                                .child(p.nombre.clone()),
                        )
                        .child(
                            div()
                                .text_xs()
                                .text_color(cx.theme().muted_foreground)
                                .truncate()
                                .child(resumen_proyecto(p)),
                        ),
                )
                .child(vista.boton_fijar(pid, cx))
                .child(
                    Icon::new(IconName::ChevronRight)
                        .small()
                        .text_color(cx.theme().muted_foreground),
                ),
        )
        .when(p.progreso.tareas > 0, |d| {
            d.child(
                Progress::new(("prog-proy", pid as u64))
                    .xsmall()
                    .value(p.progreso.porcentaje())
                    .color(color),
            )
        })
}

fn resumen_proyecto(p: &Proyecto) -> String {
    let mut partes = vec![
        p.estado.etiqueta().to_string(),
        format!("{}/{} tareas", p.progreso.completadas, p.progreso.tareas),
    ];
    if let Some(f) = &p.fecha_fin
        && !f.is_empty()
    {
        partes.push(format!("Entrega {f}"));
    }
    if !p.descripcion.trim().is_empty() {
        partes.push(p.descripcion.trim().to_string());
    }
    partes.join(" · ")
}

/// Página del proyecto: cabecera y sus tareas en la vista elegida.
pub fn render_detalle_proyecto(
    vista: &mut OrganizacionesView,
    org: &Organizacion,
    proyecto: &Proyecto,
    window: &mut Window,
    cx: &mut Context<OrganizacionesView>,
) -> AnyElement {
    let pid = proyecto.id;
    let org_id = org.id;
    let puede_editar = org.puede("proyectos:editar");
    let puede_eliminar = org.puede("proyectos:eliminar");
    let proy_clone = proyecto.clone();
    let equipos = vista.equipos.clone();
    let miembros = vista.miembros.clone();
    let color = parsear_color_hex(proyecto.color.as_deref())
        .map(Into::into)
        .unwrap_or(cx.theme().primary);
    let tareas = vista.vistas_tareas(
        Ambito {
            organizacion_id: Some(org_id),
            proyecto_id: Some(pid),
            equipo_id: None,
        },
        window,
        cx,
    );

    v_flex()
        .size_full()
        .p_6()
        .gap_4()
        .child(
            h_flex()
                .gap_2()
                .justify_between()
                .child(
                    h_flex()
                        .gap_2()
                        .min_w_0()
                        .flex_1()
                        .child(
                            Button::new("volver-proyectos")
                                .ghost()
                                .small()
                                .icon(IconName::ArrowLeft)
                                .label("Proyectos")
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.proyecto_activo = None;
                                    cx.notify();
                                })),
                        )
                        .child(div().size_2p5().flex_none().rounded_full().bg(color))
                        .child(
                            div()
                                .text_lg()
                                .font_semibold()
                                .truncate()
                                .child(proyecto.nombre.clone()),
                        ),
                )
                .child(
                    h_flex()
                        .gap_1p5()
                        .child(vista.boton_fijar(pid, cx))
                        .child(
                            Button::new("notas-proyecto")
                                .outline()
                                .small()
                                .icon(IconName::StickyNote)
                                .label("Notas")
                                .on_click(cx.listener(move |this, _, w, cx| {
                                    this.abrir_notas_de(pid, w, cx);
                                })),
                        )
                        .child(
                            Button::new("releases-proyecto")
                                .outline()
                                .small()
                                .icon(IconName::Package)
                                .label("Builds")
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.viendo_releases = true;
                                    cx.notify();
                                })),
                        )
                        .when(puede_editar, |row| {
                            row.child(
                                Button::new("editar-proyecto-det")
                                    .outline()
                                    .small()
                                    .icon(IconName::Pencil)
                                    .label("Editar")
                                    .on_click(cx.listener(move |_, _, w, cx| {
                                        let weak = cx.entity().downgrade();
                                        abrir_dialogo_proyecto(
                                            org_id,
                                            Some(proy_clone.clone()),
                                            equipos.clone(),
                                            miembros.clone(),
                                            weak,
                                            w,
                                            cx,
                                        );
                                    })),
                            )
                        })
                        .when(puede_eliminar, |row| {
                            let nombre = proyecto.nombre.clone();
                            row.child(
                                Button::new("eliminar-proyecto-det")
                                    .ghost()
                                    .small()
                                    .icon(IconName::Delete)
                                    .tooltip("Eliminar proyecto")
                                    .on_click(cx.listener(move |this, _, w, cx| {
                                        this.confirmar_eliminar_proyecto(
                                            org_id, pid, &nombre, w, cx,
                                        );
                                    })),
                            )
                        }),
                ),
        )
        .child(
            v_flex()
                .gap_1()
                .child(
                    div()
                        .text_xs()
                        .text_color(cx.theme().muted_foreground)
                        .child(resumen_proyecto(proyecto)),
                )
                .when(proyecto.progreso.tareas > 0, |d| {
                    d.child(
                        Progress::new(("prog-proy-det", pid as u64))
                            .xsmall()
                            .value(proyecto.progreso.porcentaje())
                            .color(color),
                    )
                }),
        )
        .child(div().flex_1().min_h_0().child(tareas))
        .into_any_element()
}

/// «Builds» del proyecto abierto, a todo el ancho.
pub fn render_releases(
    vista: &mut OrganizacionesView,
    org_id: i64,
    proyecto: &Proyecto,
    window: &mut Window,
    cx: &mut Context<OrganizacionesView>,
) -> AnyElement {
    let releases = vista
        .releases
        .entry(proyecto.id)
        .or_insert_with(|| cx.new(|cx| ReleasesView::new(org_id, proyecto.id, window, cx)))
        .clone();
    v_flex()
        .size_full()
        .p_6()
        .gap_3()
        .child(
            h_flex().child(
                Button::new("volver-proyecto")
                    .ghost()
                    .small()
                    .icon(IconName::ArrowLeft)
                    .label(proyecto.nombre.clone())
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.viendo_releases = false;
                        cx.notify();
                    })),
            ),
        )
        .child(div().flex_1().min_h_0().child(releases))
        .into_any_element()
}
