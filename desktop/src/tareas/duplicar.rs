//! «Duplicar» una tarea (`POST /api/tareas/{id}/duplicar`), con el permiso que exige la web.

use gpui_kit::component::notification::Notification;
use gpui_kit::component::*;
use gpui_kit::*;
use serde::Deserialize;
use serde_json::json;

use super::TareasView;
use crate::api::{Api, ErrorApi};
use crate::modelos::Tarea;

#[derive(Deserialize)]
struct Permiso {
    recurso: String,
    accion: String,
}

/// Como `usePermisos` de la web: sin la ruta (404) se permite. `None` si no se pudo saber:
/// mientras no se ofrece, y la vista lo vuelve a pedir en la siguiente recarga.
fn permite(permisos: Result<Vec<Permiso>, ErrorApi>, accion: &str) -> Option<bool> {
    match permisos {
        Ok(lista) => Some(
            lista
                .iter()
                .any(|p| p.recurso == "tareas" && p.accion == accion),
        ),
        Err(e) => (e.estado == Some(404)).then_some(true),
    }
}

/// Si el rol permite `tareas:<accion>`. Bloqueante.
pub(crate) fn puede_en_tareas(api: &Api, accion: &str) -> Option<bool> {
    permite(api.get("/permisos/mios"), accion)
}

impl TareasView {
    pub(super) fn cargar_permisos(&mut self, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        cx.spawn(async move |this, cx| {
            let puede = cx
                .background_spawn(async move {
                    (
                        puede_en_tareas(&api, "crear"),
                        puede_en_tareas(&api, "actualizar"),
                    )
                })
                .await;
            this.update(cx, |this, cx| {
                if let (Some(crear), Some(actualizar)) = puede {
                    (this.puede_duplicar, this.puede_mover) = (crear, actualizar);
                    this.permisos_cargados = true;
                    cx.notify();
                }
            })
            .ok();
        })
        .detach();
    }

    /// Necesita red: la copia la hace el servidor. Al terminar queda abierta la copia.
    pub(super) fn duplicar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        if std::mem::replace(&mut self.duplicando, true) {
            return;
        }
        cx.notify();
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    api.post::<Tarea>(&format!("/tareas/{id}/duplicar"), json!({}))
                })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.duplicando = false;
                match r {
                    Ok(copia) => {
                        window.push_notification(Notification::success("Tarea duplicada."), cx);
                        // Aunque el filtro no la incluya, se sigue viendo.
                        this.seleccion = Some(copia.id);
                        this.retenida = Some(copia);
                        this.refrescar(window, cx);
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }
}

#[cfg(test)]
mod tests {
    use super::{ErrorApi, Permiso, permite};

    #[test]
    fn sigue_el_permiso_de_la_web() {
        let con = |accion: &str| {
            Ok(vec![Permiso {
                recurso: "tareas".into(),
                accion: accion.into(),
            }])
        };
        let error = |estado| {
            Err(ErrorApi {
                estado,
                mensaje: String::new(),
            })
        };
        assert_eq!(permite(con("crear"), "crear"), Some(true));
        assert_eq!(permite(con("leer"), "crear"), Some(false));
        assert_eq!(permite(error(Some(404)), "crear"), Some(true));
        assert_eq!(permite(error(None), "crear"), None);
        assert_eq!(permite(error(Some(500)), "crear"), None);
    }
}
