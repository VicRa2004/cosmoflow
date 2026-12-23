//! Pestaña «Notas» de la organización, como `NotasOrganizacionPage` de la web: las notas
//! compartidas son de un proyecto (RN-33), así que se elige cuál; por defecto, el primero fijado.

use gpui_kit::assets::IconName;
use gpui_kit::component::button::Button;
use gpui_kit::component::menu::{DropdownMenu as _, PopupMenuItem};
use gpui_kit::component::*;
use gpui_kit::*;

use super::{OrganizacionesView, PestanaOrg};
use crate::modelos::Organizacion;
use crate::notas::{Ambito, NotaDeProyecto, NotasView};

/// El elegido si sigue existiendo; si no, el primer fijado y, sin fijados, el primero.
fn proyecto_de_notas(elegido: Option<i64>, proyectos: &[i64], fijados: &[i64]) -> Option<i64> {
    elegido
        .filter(|id| proyectos.contains(id))
        .or_else(|| proyectos.iter().copied().find(|id| fijados.contains(id)))
        .or_else(|| proyectos.first().copied())
}

impl OrganizacionesView {
    fn proyecto_notas(&self) -> Option<i64> {
        let ids: Vec<i64> = self.proyectos.iter().map(|p| p.id).collect();
        let fijados = self
            .seleccion
            .and_then(|org| self.fijados.get(&org))
            .map(Vec::as_slice)
            .unwrap_or_default();
        proyecto_de_notas(self.notas_proyecto, &ids, fijados)
    }

    fn vista_notas(
        &mut self,
        organizacion_id: i64,
        proyecto_id: i64,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Entity<NotasView> {
        let ambito = Ambito::Proyecto {
            organizacion_id,
            proyecto_id,
        };
        self.notas
            .entry(proyecto_id)
            .or_insert_with(|| cx.new(|cx| NotasView::con_ambito(ambito, window, cx)))
            .clone()
    }

    /// Pone al día la bóveda a la vista, si ya se había abierto.
    pub(super) fn recargar_notas(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(vista) = self.proyecto_notas().and_then(|id| self.notas.get(&id)) {
            vista.update(cx, |v, cx| v.cargar(window, cx));
        }
    }

    /// Botón «Notas» de la página de un proyecto.
    pub(super) fn abrir_notas_de(
        &mut self,
        proyecto_id: i64,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.proyecto_activo = None;
        self.notas_proyecto = Some(proyecto_id);
        self.pestana = PestanaOrg::Notas;
        self.recargar_notas(window, cx);
        cx.notify();
    }

    /// Abre una nota de proyecto pedida desde fuera (búsqueda global, enlace).
    pub fn abrir_nota(
        &mut self,
        nota: &NotaDeProyecto,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.ir_a_notas(nota.organizacion_id, nota.proyecto_id, window, cx);
        let vista = self.vista_notas(nota.organizacion_id, nota.proyecto_id, window, cx);
        vista.update(cx, |v, cx| v.abrir_por_id(nota.id, window, cx));
    }
}

pub(super) fn render_notas(
    vista: &mut OrganizacionesView,
    org: &Organizacion,
    window: &mut Window,
    cx: &mut Context<OrganizacionesView>,
) -> AnyElement {
    let Some(proyecto_id) = vista.proyecto_notas() else {
        return div()
            .p_6()
            .text_sm()
            .text_color(cx.theme().muted_foreground)
            .child(
                "Sin proyectos. Las notas compartidas viven en un proyecto: crea uno para empezar.",
            )
            .into_any_element();
    };
    let proyectos: Vec<(i64, SharedString)> = vista
        .proyectos
        .iter()
        .map(|p| (p.id, p.nombre.clone().into()))
        .collect();
    let nombre = proyectos
        .iter()
        .find(|(id, _)| *id == proyecto_id)
        .map(|(_, n)| n.clone())
        .unwrap_or_default();
    let boveda = vista.vista_notas(org.id, proyecto_id, window, cx);
    let dueno = cx.entity().downgrade();
    v_flex()
        .size_full()
        .child(
            h_flex().px_3().pt_3().child(
                Button::new("proyecto-de-notas")
                    .outline()
                    .small()
                    .icon(IconName::Folder)
                    .label(format!("Proyecto · {nombre}"))
                    .dropdown_caret(true)
                    .dropdown_menu(move |mut menu, _, _| {
                        menu = menu.min_w(px(240.)).max_h(px(400.)).scrollable(true);
                        for (id, nombre) in &proyectos {
                            let (id, dueno) = (*id, dueno.clone());
                            menu = menu.item(
                                PopupMenuItem::new(nombre.clone())
                                    .checked(id == proyecto_id)
                                    .on_click(move |_, window, cx| {
                                        dueno
                                            .update(cx, |v, cx| v.abrir_notas_de(id, window, cx))
                                            .ok();
                                    }),
                            );
                        }
                        menu
                    }),
            ),
        )
        .child(div().flex_1().min_h_0().child(boveda))
        .into_any_element()
}

#[cfg(test)]
mod tests {
    use super::proyecto_de_notas;

    #[test]
    fn el_proyecto_de_notas_es_el_elegido_el_fijado_o_el_primero() {
        let proyectos = [1, 2, 3];
        assert_eq!(proyecto_de_notas(Some(3), &proyectos, &[2]), Some(3));
        assert_eq!(proyecto_de_notas(Some(9), &proyectos, &[3, 2]), Some(2));
        assert_eq!(proyecto_de_notas(None, &proyectos, &[]), Some(1));
        assert_eq!(proyecto_de_notas(None, &[], &[2]), None);
    }
}
