//! Gestión de carpetas desde Notas (como `CarpetaDialog` de la web y `carpeta_form_sheet` de
//! móvil): crear dentro de la carpeta filtrada, renombrar y eliminar. Funciona sin conexión.

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    button::Button,
    input::{Input, InputState},
    menu::{DropdownMenu as _, PopupMenuItem},
    notification::Notification,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde_json::{Value, json};

use super::NotasView;
use crate::modelos::Carpeta;

impl NotasView {
    /// Botón con el menú de carpetas, junto al filtro.
    pub(super) fn menu_carpetas(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let vista = cx.entity().downgrade();
        let actual = self
            .filtro_carpeta
            .and_then(|id| self.carpetas.iter().find(|c| c.id == id))
            .cloned();
        let permisos = self.permisos.clone();
        let visible = permisos.puede("crear")
            || (actual.is_some() && (permisos.puede("actualizar") || permisos.puede("eliminar")));
        let boton = Button::new("menu-carpetas")
            .icon(IconName::FolderPlus)
            .small()
            .outline()
            .tooltip("Carpetas")
            .dropdown_menu(move |mut menu, _, _| {
                let accion = |etiqueta: &'static str,
                              icono: IconName,
                              f: fn(&mut NotasView, &mut Window, &mut Context<NotasView>)| {
                    let vista = vista.clone();
                    PopupMenuItem::new(etiqueta)
                        .icon(icono)
                        .on_click(move |_, window, cx| {
                            vista.update(cx, |v, cx| f(v, window, cx)).ok();
                        })
                };
                menu = menu.min_w(px(200.));
                if permisos.puede("crear") {
                    menu = menu.item(accion(
                        if actual.is_some() {
                            "Nueva subcarpeta"
                        } else {
                            "Nueva carpeta"
                        },
                        IconName::FolderPlus,
                        |v, w, cx| v.dialogo_carpeta(None, w, cx),
                    ));
                }
                if actual.is_none() {
                    return menu;
                }
                menu = menu.separator();
                if permisos.puede("actualizar") {
                    menu = menu.item(accion("Renombrar carpeta", IconName::Pencil, |v, w, cx| {
                        let actual = v
                            .filtro_carpeta
                            .and_then(|id| v.carpetas.iter().find(|c| c.id == id))
                            .cloned();
                        v.dialogo_carpeta(actual, w, cx)
                    }));
                }
                if permisos.puede("eliminar") {
                    menu = menu.item(accion("Eliminar carpeta", IconName::Trash, |v, w, cx| {
                        if let Some(id) = v.filtro_carpeta {
                            v.confirmar_eliminar_carpeta(id, w, cx);
                        }
                    }));
                }
                menu
            });
        div().when(visible, |d| d.child(boton))
    }

    /// `None` = crear (dentro de la carpeta filtrada); `Some` = renombrar.
    pub(super) fn dialogo_carpeta(
        &mut self,
        carpeta: Option<Carpeta>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let nombre = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("Nombre de la carpeta")
                .default_value(
                    carpeta
                        .as_ref()
                        .map(|c| c.nombre.clone())
                        .unwrap_or_default(),
                )
        });
        nombre.read(cx).focus_handle(cx).focus(window, cx);
        let padre = self.filtro_carpeta;
        let vista = cx.entity().downgrade();
        window.open_dialog(cx, move |dialog, _, _| {
            let nombre = nombre.clone();
            let vista = vista.clone();
            let carpeta = carpeta.clone();
            dialog
                .title(if carpeta.is_some() {
                    "Renombrar carpeta"
                } else {
                    "Nueva carpeta"
                })
                .w(px(420.))
                .child(Input::new(&nombre))
                .button_props(
                    dialog::DialogButtonProps::default()
                        .ok_text("Guardar")
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    let texto = nombre.read(cx).value().trim().to_string();
                    if texto.is_empty() {
                        return false;
                    }
                    let id = carpeta.as_ref().map(|c| c.id);
                    vista
                        .update(cx, |v, cx| v.guardar_carpeta(id, texto, padre, window, cx))
                        .ok();
                    true
                })
        });
    }

    fn guardar_carpeta(
        &mut self,
        id: Option<i64>,
        nombre: String,
        padre: Option<i64>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let proyecto_id = self.ambito.proyecto_id();
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    match id {
                        Some(id) => api
                            .put::<Value>(&format!("/carpetas/{id}"), json!({ "nombre": nombre })),
                        None => {
                            let mut cuerpo = json!({ "nombre": nombre, "padreId": padre });
                            if let Some(id) = proyecto_id {
                                cuerpo["proyectoId"] = json!(id);
                            }
                            api.post::<Value>("/carpetas", cuerpo)
                        }
                    }
                })
                .await;
            this.update_in(cx, |this, window, cx| match r {
                Ok(_) => this.cargar(window, cx),
                Err(e) => window.push_notification(
                    Notification::error(format!("No se pudo guardar la carpeta: {e}")),
                    cx,
                ),
            })
            .ok();
        })
        .detach();
    }

    pub(super) fn confirmar_eliminar_carpeta(
        &mut self,
        id: i64,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        window.open_alert_dialog(cx, move |dialog, _, _| {
            let vista = vista.clone();
            dialog
                .title("¿Eliminar la carpeta?")
                .child("Sus notas y subcarpetas pasan a la carpeta superior; no se borra ninguna nota.")
                .button_props(
                    dialog::DialogButtonProps::default()
                        .ok_text("Eliminar")
                        .ok_variant(button::ButtonVariant::Danger)
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    vista
                        .update(cx, |v, cx| v.eliminar_carpeta(id, window, cx))
                        .ok();
                    true
                })
        });
    }

    fn eliminar_carpeta(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.delete(&format!("/carpetas/{id}")) })
                .await;
            this.update_in(cx, |this, window, cx| match r {
                Ok(()) => {
                    // Su contenido sube a la carpeta superior.
                    if this.filtro_carpeta == Some(id) {
                        this.filtro_carpeta = this
                            .carpetas
                            .iter()
                            .find(|c| c.id == id)
                            .and_then(|c| c.padre_id);
                    }
                    this.cargar(window, cx);
                }
                Err(e) => window.push_notification(
                    Notification::error(format!("No se pudo eliminar la carpeta: {e}")),
                    cx,
                ),
            })
            .ok();
        })
        .detach();
    }
}
