//! Vista de carpetas de Notas, como `ExploradorCarpeta` de la web: migas, cuadrícula de carpetas
//! y notas, y arrastrar (o «Mover a…») para cambiarlas de carpeta. La carpeta abierta es la
//! misma que filtra la lista (`filtro_carpeta`).

use std::rc::Rc;

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme, IndexPath,
    button::{Button, ButtonVariants as _},
    menu::{ContextMenuExt as _, PopupMenu, PopupMenuItem},
    notification::Notification,
    select::{Select, SelectState},
    spinner::Spinner,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde_json::json;

use super::datos::{
    Permisos, cadena_de, carpeta_cabe_en, contenido_de, etiqueta_elementos, formatear_fecha,
    opciones_carpeta,
};
use super::{ModoEditor, NotasView};
use crate::modelos::{Carpeta, Nota, NotaIndice};

/// shortcut: notas que se pintan por carpeta, sin virtualizar; usar una lista virtual si
/// alguien junta más en una sola carpeta y no le basta con buscar.
const MAX_TARJETAS: usize = 200;

/// Nota o carpeta que se arrastra; también es su propia vista previa bajo el puntero.
#[derive(Clone, Debug)]
pub struct Arrastrado {
    es_carpeta: bool,
    id: i64,
    /// Carpeta en la que está.
    origen: Option<i64>,
    nombre: SharedString,
}

impl Arrastrado {
    pub fn nota(id: i64, carpeta_id: Option<i64>, titulo: &str) -> Self {
        Self {
            es_carpeta: false,
            id,
            origen: carpeta_id,
            nombre: titulo.to_string().into(),
        }
    }

    fn carpeta(c: &Carpeta) -> Self {
        Self {
            es_carpeta: true,
            id: c.id,
            origen: c.padre_id,
            nombre: c.nombre.clone().into(),
        }
    }

    fn puede_ir_a(&self, destino: Option<i64>, carpetas: &[Carpeta]) -> bool {
        self.origen != destino && (!self.es_carpeta || carpeta_cabe_en(self.id, destino, carpetas))
    }
}

impl Render for Arrastrado {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        h_flex()
            .gap_2()
            .px_3()
            .py_2()
            .max_w(rems(16.))
            .rounded(cx.theme().radius)
            .border_1()
            .border_color(cx.theme().drag_border)
            .bg(cx.theme().popover)
            .text_color(cx.theme().popover_foreground)
            .text_sm()
            .child(
                Icon::new(if self.es_carpeta {
                    IconName::Folder
                } else {
                    IconName::FileText
                })
                .small(),
            )
            .child(div().min_w_0().truncate().child(self.nombre.clone()))
    }
}

/// Acciones del menú contextual de una nota comunes a la lista y la cuadrícula.
pub fn acciones_nota(
    mut menu: PopupMenu,
    nota: &Arrastrado,
    is_fijada: bool,
    vista: &WeakEntity<NotasView>,
    permisos: &Permisos,
) -> PopupMenu {
    let id = nota.id;
    if permisos.puede("actualizar") {
        let (fijar, mover) = (vista.clone(), vista.clone());
        let nota = nota.clone();
        menu = menu
            .item(
                PopupMenuItem::new(if is_fijada { "Desfijar" } else { "Fijar" })
                    .icon(if is_fijada {
                        IconName::PinOff
                    } else {
                        IconName::Pin
                    })
                    .on_click(move |_, window, cx| {
                        fijar
                            .update(cx, |v, cx| v.alternar_fijada(id, !is_fijada, window, cx))
                            .ok();
                    }),
            )
            .item(
                PopupMenuItem::new("Mover a…")
                    .icon(IconName::FolderInput)
                    .on_click(move |_, window, cx| {
                        mover
                            .update(cx, |v, cx| v.dialogo_mover(nota.clone(), window, cx))
                            .ok();
                    }),
            );
    }
    // Creada sin conexión: el servidor aún no la tiene.
    if permisos.puede("crear") && id > 0 {
        let duplicar = vista.clone();
        menu = menu.item(
            PopupMenuItem::new("Duplicar")
                .icon(IconName::Copy)
                .on_click(move |_, window, cx| {
                    duplicar
                        .update(cx, |v, cx| v.duplicar(id, false, window, cx))
                        .ok();
                }),
        );
    }
    if permisos.puede("eliminar") {
        let eliminar = vista.clone();
        menu = menu.separator().item(
            PopupMenuItem::new("Eliminar")
                .icon(IconName::Delete)
                .on_click(move |_, window, cx| {
                    eliminar
                        .update(cx, |v, cx| v.confirmar_eliminar(id, window, cx))
                        .ok();
                }),
        );
    }
    menu
}

impl NotasView {
    pub(super) fn alternar_vista(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.vista_carpetas = !self.vista_carpetas;
        crate::preferencias::cambiar_notas_en_carpetas(self.vista_carpetas, cx);
        self.cargar_interno(false, window, cx);
    }

    /// Navega en la cuadrícula; la nota abierta a la derecha no cambia.
    fn abrir_carpeta(&mut self, id: Option<i64>, window: &mut Window, cx: &mut Context<Self>) {
        self.filtro_carpeta = id;
        self.sincronizar_selectores_carpeta(window, cx);
        cx.notify();
    }

    /// Pie de la cuadrícula: «2 carpetas · 5 notas».
    pub(super) fn resumen_carpeta(&self) -> String {
        let (carpetas, notas) = contenido_de(self.filtro_carpeta, &self.carpetas, &self.indice);
        let plural = |n: usize, uno: &str| format!("{n} {uno}{}", if n == 1 { "" } else { "s" });
        format!(
            "{} · {}",
            plural(carpetas.len(), "carpeta"),
            plural(notas.len(), "nota")
        )
    }

    /// Acepta soltar una nota o carpeta en `destino` (`None`: la raíz) y lo resalta.
    fn soltable<E: InteractiveElement>(
        &self,
        elemento: E,
        destino: Option<i64>,
        carpetas: &Rc<Vec<Carpeta>>,
        cx: &mut Context<Self>,
    ) -> E {
        let carpetas = carpetas.clone();
        let puede_mover = self.permisos.puede("actualizar");
        elemento
            .can_drop(move |valor, _, _| {
                puede_mover
                    && valor
                        .downcast_ref::<Arrastrado>()
                        .is_some_and(|a| a.puede_ir_a(destino, &carpetas))
            })
            .drag_over::<Arrastrado>(|estilo, _, _, cx| {
                estilo
                    .bg(cx.theme().drop_target)
                    .border_color(cx.theme().drag_border)
            })
            .on_drop(cx.listener(move |this, a: &Arrastrado, window, cx| {
                this.mover(a.clone(), destino, window, cx);
            }))
    }

    /// Ruta de la carpeta abierta; cada tramo navega y admite soltar.
    pub(super) fn migas(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let carpetas = Rc::new(self.carpetas.clone());
        let cadena = cadena_de(self.filtro_carpeta, &self.carpetas);
        let tramos: Vec<(Option<i64>, String)> = std::iter::once((None, "Raíz".to_string()))
            .chain(cadena.iter().map(|c| (Some(c.id), c.nombre.clone())))
            .collect();
        let mut fila = h_flex().flex_1().min_w_0().flex_wrap().gap_0p5();
        for (id, nombre) in tramos {
            if id.is_some() {
                fila = fila.child(
                    Icon::new(IconName::ChevronRight)
                        .xsmall()
                        .text_color(cx.theme().muted_foreground),
                );
            }
            let clave = id.map_or("miga-raiz".into(), |id| {
                ElementId::from(("miga", id as u64))
            });
            let tramo = div()
                .rounded(cx.theme().radius)
                .border_1()
                .border_color(cx.theme().transparent)
                .child(
                    Button::new(clave)
                        .ghost()
                        .xsmall()
                        .label(nombre)
                        .selected(id == self.filtro_carpeta)
                        .on_click(cx.listener(move |this, _, window, cx| {
                            this.abrir_carpeta(id, window, cx);
                        })),
                );
            fila = fila.child(self.soltable(tramo, id, &carpetas, cx));
        }
        fila
    }

    /// Tarjeta base, alcanzable con Tab y activable con Intro.
    fn tarjeta(
        id: impl Into<ElementId>,
        nombre: &str,
        arrastrado: Arrastrado,
        cx: &App,
    ) -> Stateful<Div> {
        let (hover, anillo) = (cx.theme().accent.opacity(0.6), cx.theme().ring);
        v_flex()
            .id(id)
            .w(rems(10.5))
            .p_3()
            .gap_2()
            .rounded(cx.theme().radius)
            .border_1()
            .border_color(cx.theme().border)
            .tab_index(0)
            .role(Role::Button)
            .aria_label(nombre.to_string())
            .hover(move |s| s.bg(hover))
            .focus_visible(move |s| s.border_color(anillo))
            .on_drag(arrastrado, |a, _, _, cx| cx.new(|_| a.clone()))
    }

    fn tarjeta_carpeta(
        &self,
        c: &Carpeta,
        carpetas: &Rc<Vec<Carpeta>>,
        cx: &mut Context<Self>,
    ) -> impl IntoElement + use<> {
        let id = c.id;
        let arrastrado = Arrastrado::carpeta(c);
        let vista = cx.entity().downgrade();
        let carpeta = c.clone();
        let permisos = self.permisos.clone();
        let tarjeta = Self::tarjeta(("carpeta", id as u64), &c.nombre, arrastrado.clone(), cx)
            .child(Icon::new(IconName::Folder).text_color(cx.theme().muted_foreground))
            .child(
                div()
                    .w_full()
                    .truncate()
                    .text_sm()
                    .font_medium()
                    .child(c.nombre.clone()),
            )
            .child(
                div()
                    .text_xs()
                    .text_color(cx.theme().muted_foreground)
                    .child(etiqueta_elementos(id, &self.carpetas, &self.indice)),
            )
            .on_click(cx.listener(move |this, _, window, cx| {
                this.abrir_carpeta(Some(id), window, cx);
            }));
        self.soltable(tarjeta, Some(id), carpetas, cx)
            .context_menu(move |mut menu, _, _| {
                if permisos.puede("actualizar") {
                    let (renombrar, mover) = (vista.clone(), vista.clone());
                    let carpeta = carpeta.clone();
                    let arrastrado = arrastrado.clone();
                    menu = menu
                        .item(
                            PopupMenuItem::new("Renombrar…")
                                .icon(IconName::Pencil)
                                .on_click(move |_, window, cx| {
                                    renombrar
                                        .update(cx, |v, cx| {
                                            v.dialogo_carpeta(Some(carpeta.clone()), window, cx)
                                        })
                                        .ok();
                                }),
                        )
                        .item(
                            PopupMenuItem::new("Mover a…")
                                .icon(IconName::FolderInput)
                                .on_click(move |_, window, cx| {
                                    mover
                                        .update(cx, |v, cx| {
                                            v.dialogo_mover(arrastrado.clone(), window, cx)
                                        })
                                        .ok();
                                }),
                        );
                }
                if permisos.puede("eliminar") {
                    let eliminar = vista.clone();
                    menu = menu.separator().item(
                        PopupMenuItem::new("Eliminar…")
                            .icon(IconName::Trash)
                            .on_click(move |_, window, cx| {
                                eliminar
                                    .update(cx, |v, cx| {
                                        v.confirmar_eliminar_carpeta(id, window, cx)
                                    })
                                    .ok();
                            }),
                    );
                }
                menu
            })
    }

    fn tarjeta_nota(&self, n: &NotaIndice, cx: &mut Context<Self>) -> impl IntoElement + use<> {
        let id = n.id;
        let is_fijada = n.is_fijada;
        let arrastrado = Arrastrado::nota(id, n.carpeta_id, &n.titulo);
        let vista = cx.entity().downgrade();
        let permisos = self.permisos.clone();
        Self::tarjeta(
            ("tarjeta-nota", id as u64),
            &n.titulo,
            arrastrado.clone(),
            cx,
        )
        .when(self.seleccion == Some(id), |d| d.bg(cx.theme().accent))
        .child(
            h_flex()
                .gap_1()
                .text_color(cx.theme().muted_foreground)
                .child(Icon::new(IconName::FileText).small())
                .when(is_fijada, |d| d.child(Icon::new(IconName::Pin).small())),
        )
        .child(
            div()
                .w_full()
                .line_clamp(2)
                .text_sm()
                .font_medium()
                .child(n.titulo.clone()),
        )
        .child(
            div()
                .text_xs()
                .text_color(cx.theme().muted_foreground)
                .child(formatear_fecha(&n.updated_at).to_string()),
        )
        .on_click(cx.listener(move |this, _, window, cx| {
            this.abrir_por_id(id, window, cx);
        }))
        .context_menu(move |menu, _, _| {
            acciones_nota(menu, &arrastrado, is_fijada, &vista, &permisos)
        })
    }

    pub(super) fn cuadricula(&self, cargando: bool, cx: &mut Context<Self>) -> AnyElement {
        let (subcarpetas, notas) = contenido_de(self.filtro_carpeta, &self.carpetas, &self.indice);
        if subcarpetas.is_empty() && notas.is_empty() {
            return div()
                .p_4()
                .text_sm()
                .text_color(cx.theme().muted_foreground)
                .map(|d| {
                    if cargando {
                        d.flex().justify_center().child(Spinner::new())
                    } else if self.filtro_carpeta.is_some() {
                        d.child("Carpeta vacía. Crea una nota o subcarpeta aquí.")
                    } else if self.ambito.proyecto_id().is_some() {
                        d.child("Aún no hay notas en este proyecto.")
                    } else {
                        d.child("Aún no tienes notas.")
                    }
                })
                .into_any_element();
        }
        let carpetas = Rc::new(self.carpetas.clone());
        let ocultas = notas.len().saturating_sub(MAX_TARJETAS);
        let seccion = |titulo: &'static str, tarjetas: Vec<AnyElement>, cx: &App| {
            v_flex()
                .gap_2()
                .child(
                    div()
                        .text_xs()
                        .font_medium()
                        .text_color(cx.theme().muted_foreground)
                        .child(titulo),
                )
                .child(
                    h_flex()
                        .flex_wrap()
                        .items_start()
                        .gap_2()
                        .children(tarjetas),
                )
        };
        let tarjetas_carpetas: Vec<_> = subcarpetas
            .into_iter()
            .map(|c| self.tarjeta_carpeta(c, &carpetas, cx).into_any_element())
            .collect();
        let tarjetas_notas: Vec<_> = notas
            .into_iter()
            .take(MAX_TARJETAS)
            .map(|n| self.tarjeta_nota(n, cx).into_any_element())
            .collect();
        v_flex()
            .p_1()
            .gap_4()
            .when(!tarjetas_carpetas.is_empty(), |d| {
                d.child(seccion("Carpetas", tarjetas_carpetas, cx))
            })
            .when(!tarjetas_notas.is_empty(), |d| {
                d.child(seccion("Notas", tarjetas_notas, cx))
            })
            .when(ocultas > 0, |d| {
                d.child(
                    div()
                        .text_xs()
                        .text_color(cx.theme().muted_foreground)
                        .child(format!("Hay {ocultas} notas más: usa el buscador.")),
                )
            })
            .into_any_element()
    }

    /// Alternativa con teclado a arrastrar: elegir la carpeta de destino.
    fn dialogo_mover(&mut self, a: Arrastrado, window: &mut Window, cx: &mut Context<Self>) {
        let destinos: Vec<Carpeta> = self
            .carpetas
            .iter()
            .filter(|c| !a.es_carpeta || carpeta_cabe_en(a.id, Some(c.id), &self.carpetas))
            .cloned()
            .collect();
        let select = cx.new(|cx| {
            let mut estado = SelectState::new(
                opciones_carpeta(&destinos, "Raíz"),
                Some(IndexPath::default()),
                window,
                cx,
            );
            estado.set_selected_value(&a.origen, window, cx);
            estado
        });
        let vista = cx.entity().downgrade();
        window.open_dialog(cx, move |dialog, _, _| {
            let (select_ok, vista, a) = (select.clone(), vista.clone(), a.clone());
            dialog
                .title(format!("Mover «{}»", a.nombre))
                .w(px(420.))
                .child(Select::new(&select).icon(IconName::Folder))
                .button_props(
                    dialog::DialogButtonProps::default()
                        .ok_text("Mover")
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    let destino = select_ok.read(cx).selected_value().copied().flatten();
                    vista
                        .update(cx, |v, cx| v.mover(a.clone(), destino, window, cx))
                        .ok();
                    true
                })
        });
    }

    fn mover(
        &mut self,
        a: Arrastrado,
        destino: Option<i64>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.permisos.niega("actualizar") || !a.puede_ir_a(destino, &self.carpetas) {
            return;
        }
        let api = crate::api(cx);
        let id = a.id;
        cx.spawn_in(window, async move |this, cx| {
            if a.es_carpeta {
                let r = cx
                    .background_spawn(async move {
                        api.put::<Carpeta>(
                            &format!("/carpetas/{id}"),
                            json!({ "padreId": destino }),
                        )
                    })
                    .await;
                this.update_in(cx, |this, window, cx| match r {
                    Ok(movida) => {
                        if let Some(local) = this.carpetas.iter_mut().find(|c| c.id == id) {
                            *local = movida;
                        }
                        this.sincronizar_selectores_carpeta(window, cx);
                        cx.notify();
                    }
                    Err(e) => avisar_error(e, window, cx),
                })
                .ok();
            } else {
                let r = cx
                    .background_spawn(async move {
                        api.put::<Nota>(&format!("/notas/{id}"), json!({ "carpetaId": destino }))
                    })
                    .await;
                this.update_in(cx, |this, window, cx| match r {
                    Ok(nota) => {
                        this.aplicar_nota(nota, cx);
                        // Al guardar, el editor la devolvería a la carpeta anterior.
                        if this.modo == ModoEditor::Editar(id) {
                            this.editor_carpeta_select
                                .update(cx, |s, cx| s.set_selected_value(&destino, window, cx));
                        }
                    }
                    Err(e) => avisar_error(e, window, cx),
                })
                .ok();
            }
        })
        .detach();
    }
}

fn avisar_error(e: crate::api::ErrorApi, window: &mut Window, cx: &mut App) {
    window.push_notification(Notification::error(format!("No se pudo mover: {e}")), cx);
}

#[cfg(test)]
mod tests {
    use super::{Arrastrado, Carpeta};

    #[test]
    fn puede_ir_a_rechaza_donde_ya_esta_y_los_ciclos() {
        let carpeta = |id, padre_id| Carpeta {
            id,
            nombre: format!("c{id}"),
            padre_id,
        };
        let carpetas = [carpeta(1, None), carpeta(2, Some(1)), carpeta(3, None)];
        let nota = Arrastrado::nota(1, Some(2), "n");
        assert!(!nota.puede_ir_a(Some(2), &carpetas));
        // El id 1 de la nota no es el de la carpeta 1.
        assert!(nota.puede_ir_a(Some(1), &carpetas) && nota.puede_ir_a(None, &carpetas));

        let c = Arrastrado::carpeta(&carpetas[0]);
        assert!(!c.puede_ir_a(None, &carpetas));
        assert!(!c.puede_ir_a(Some(1), &carpetas) && !c.puede_ir_a(Some(2), &carpetas));
        assert!(c.puede_ir_a(Some(3), &carpetas));
    }
}
