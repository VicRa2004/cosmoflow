//! «Mover tarea» (RN-45), como `MoverTareaDialog` de la web y `selector_destino_tarea_sheet`
//! de móvil: una tarea personal pasa a una organización, un equipo o un proyecto, sin vuelta
//! atrás. Se usa en el detalle de Pendientes y de Tareas.

use std::rc::Rc;

use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    button::{Button, ButtonVariants as _},
    notification::Notification,
};
use gpui_kit::*;
use serde_json::{Value, json};

use crate::modelos::{Equipo, Organizacion, Pagina, Proyecto};

type AlMover = Rc<dyn Fn(&mut Window, &mut App)>;

/// Destino elegible: texto del botón y cuerpo de `POST /tareas/{id}/mover`.
#[derive(Debug, Clone, PartialEq)]
struct Destino {
    etiqueta: String,
    cuerpo: Value,
}

/// Por organización: ella entera, sus equipos y sus proyectos (mismo orden que la web).
fn destinos(
    organizaciones: &[(Organizacion, Vec<Equipo>, Vec<Proyecto>)],
) -> Vec<(String, Vec<Destino>)> {
    organizaciones
        .iter()
        .map(|(o, equipos, proyectos)| {
            let mut lista = vec![Destino {
                etiqueta: "Toda la organización".into(),
                cuerpo: json!({ "organizacionId": o.id }),
            }];
            lista.extend(equipos.iter().map(|e| Destino {
                etiqueta: format!("Equipo · {}", e.nombre),
                cuerpo: json!({ "equipoId": e.id }),
            }));
            lista.extend(proyectos.iter().map(|p| Destino {
                etiqueta: format!("Proyecto · {}", p.nombre),
                cuerpo: json!({ "proyectoId": p.id }),
            }));
            (o.nombre.clone(), lista)
        })
        .collect()
}

/// Carga los destinos y abre el diálogo; `al_mover` se llama tras moverla.
pub fn abrir(
    tarea_id: i64,
    al_mover: impl Fn(&mut Window, &mut App) + 'static,
    window: &mut Window,
    cx: &mut App,
) {
    let api = crate::api(cx);
    let al_mover: AlMover = Rc::new(al_mover);
    window
        .spawn(cx, async move |cx| {
            let r = cx
                .background_spawn(async move {
                    // shortcut: las 50 primeras organizaciones; paginar si alguien está en más.
                    let orgs = api.get::<Pagina<Organizacion>>("/organizaciones?limite=50")?;
                    orgs.datos
                        .into_iter()
                        .map(|o| {
                            let equipos = api
                                .get::<Vec<Equipo>>(&format!("/organizaciones/{}/equipos", o.id))?;
                            let proyectos = api.get::<Vec<Proyecto>>(&format!(
                                "/organizaciones/{}/proyectos",
                                o.id
                            ))?;
                            Ok((o, equipos, proyectos))
                        })
                        .collect::<Result<Vec<_>, crate::api::ErrorApi>>()
                })
                .await;
            cx.update(|window, cx| match r {
                Ok(orgs) if orgs.is_empty() => window.push_notification(
                    Notification::info("No perteneces a ninguna organización."),
                    cx,
                ),
                Ok(orgs) => abrir_dialogo(tarea_id, destinos(&orgs), al_mover, window, cx),
                Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
            })
            .ok();
        })
        .detach();
}

fn abrir_dialogo(
    tarea_id: i64,
    grupos: Vec<(String, Vec<Destino>)>,
    al_mover: AlMover,
    window: &mut Window,
    cx: &mut App,
) {
    window.open_dialog(cx, move |dialog, _, cx| {
        let tenue = cx.theme().muted_foreground;
        let mut cuerpo = v_flex()
            .id("destinos-mover")
            .gap_3()
            .max_h(px(420.))
            .overflow_y_scroll()
            .child(div().text_sm().text_color(tenue).child(
                "Pasará a ser compartida y ya no volverá a ser personal. Sus tags personales se quitan.",
            ));
        let mut n = 0u64;
        for (org, lista) in &grupos {
            let mut grupo = v_flex()
                .gap_1()
                .child(div().text_sm().font_semibold().child(org.clone()));
            for d in lista {
                n += 1;
                let d = d.clone();
                let al_mover = al_mover.clone();
                let org = org.clone();
                grupo = grupo.child(
                    Button::new(("destino", n))
                        .ghost()
                        .small()
                        .justify_start()
                        .label(d.etiqueta.clone())
                        .on_click(move |_, window, cx| {
                            window.close_dialog(cx);
                            confirmar(tarea_id, &org, d.clone(), al_mover.clone(), window, cx);
                        }),
                );
            }
            cuerpo = cuerpo.child(grupo);
        }
        dialog.title("Mover tarea").w(px(440.)).child(cuerpo)
    });
}

fn confirmar(
    tarea_id: i64,
    org: &str,
    destino: Destino,
    al_mover: AlMover,
    window: &mut Window,
    cx: &mut App,
) {
    let texto = format!("{org} — {}. No se puede deshacer.", destino.etiqueta);
    window.open_alert_dialog(cx, move |dialog, _, _| {
        let destino = destino.clone();
        let al_mover = al_mover.clone();
        dialog
            .title("¿Mover la tarea?")
            .child(texto.clone())
            .button_props(
                dialog::DialogButtonProps::default()
                    .ok_text("Mover")
                    .show_cancel(true)
                    .cancel_text("Cancelar"),
            )
            .on_ok(move |_, window, cx| {
                mover(
                    tarea_id,
                    destino.cuerpo.clone(),
                    al_mover.clone(),
                    window,
                    cx,
                );
                true
            })
    });
}

fn mover(tarea_id: i64, cuerpo: Value, al_mover: AlMover, window: &mut Window, cx: &mut App) {
    let api = crate::api(cx);
    window
        .spawn(cx, async move |cx| {
            let r = cx
                .background_spawn(async move {
                    api.post::<Value>(&format!("/tareas/{tarea_id}/mover"), cuerpo)
                })
                .await;
            cx.update(|window, cx| match r {
                Ok(_) => {
                    window.push_notification(Notification::success("Tarea movida."), cx);
                    al_mover(window, cx);
                }
                Err(e) => window
                    .push_notification(Notification::error(format!("No se pudo mover: {e}")), cx),
            })
            .ok();
        })
        .detach();
}

#[cfg(test)]
mod tests {
    use super::destinos;
    use crate::modelos::{Equipo, Organizacion, Proyecto};
    use serde_json::json;

    #[test]
    fn destinos_por_organizacion() {
        let org = Organizacion {
            id: 1,
            nombre: "Acme".into(),
            ..Default::default()
        };
        let equipo = Equipo {
            id: 5,
            nombre: "Diseño".into(),
            ..Default::default()
        };
        let proyecto = Proyecto {
            id: 9,
            nombre: "Web".into(),
            ..Default::default()
        };
        let grupos = destinos(&[(org, vec![equipo], vec![proyecto])]);
        assert_eq!(grupos[0].0, "Acme");
        let cuerpos: Vec<_> = grupos[0].1.iter().map(|d| d.cuerpo.clone()).collect();
        assert_eq!(
            cuerpos,
            [
                json!({ "organizacionId": 1 }),
                json!({ "equipoId": 5 }),
                json!({ "proyectoId": 9 })
            ]
        );
        assert_eq!(grupos[0].1[1].etiqueta, "Equipo · Diseño");
    }
}
