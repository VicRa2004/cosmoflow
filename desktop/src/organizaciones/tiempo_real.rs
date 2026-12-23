//! Refresco silencioso de lo de la organización que depende de las tareas. Las vistas de
//! tareas y las métricas se suscriben solas.

use gpui_kit::*;

use super::OrganizacionesView;
use crate::conversacion_tarea::PaginaActividad;
use crate::eventos::{Recurso, al_cambiar};
use crate::modelos::{Pagina, Tarea};

pub(super) fn suscribir(window: &mut Window, cx: &mut Context<OrganizacionesView>) -> Subscription {
    al_cambiar(Recurso::Tareas, window, cx, refrescar)
}

fn refrescar(vista: &mut OrganizacionesView, _: &mut Window, cx: &mut Context<OrganizacionesView>) {
    let Some(org_id) = vista.seleccion else {
        return;
    };
    if vista.cargando_detalle {
        return;
    }
    vista.recargar_proyectos(cx);
    let equipo = vista.equipo_activo;
    let revisiones = (vista.revision_detalle, vista.revision_tareas_equipo);
    let api = crate::api(cx);
    cx.spawn(async move |this, cx| {
        let (actividad, tareas) = cx
            .background_spawn(async move {
                (
                    api.get::<PaginaActividad>(&format!(
                        "/tareas/actividad?organizacionId={org_id}&limite=12"
                    )),
                    equipo.map(|eid| {
                        api.get::<Pagina<Tarea>>(&format!("/tareas?limite=100&equipoId={eid}"))
                    }),
                )
            })
            .await;
        this.update(cx, |this, cx| {
            if this.seleccion != Some(org_id) || this.revision_detalle != revisiones.0 {
                return;
            }
            if let Ok(actividad) = actividad {
                this.actividad = Some(actividad);
            }
            if let Some(Ok(p)) = tareas
                && this.equipo_activo == equipo
                && this.revision_tareas_equipo == revisiones.1
            {
                this.tareas_equipo = p.datos;
            }
            cx.notify();
        })
        .ok();
    })
    .detach();
}
