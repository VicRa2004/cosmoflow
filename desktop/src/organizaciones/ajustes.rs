//! Pestaña de ajustes de una organización.

use gpui_kit::assets::IconName;
use gpui_kit::component::ActiveTheme;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::*;
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;

use crate::modelos::Organizacion;

use super::OrganizacionesView;
use super::datos::{inicial_texto, parsear_color_hex};
use super::formularios::abrir_dialogo_organizacion;

pub fn render_ajustes(org: &Organizacion, cx: &mut Context<OrganizacionesView>) -> AnyElement {
    let puede_editar = org.puede("organizacion:editar");
    let color_avatar = parsear_color_hex(org.color.as_deref());
    let org_editar = org.clone();
    let org_id = org.id;
    let org_nombre = org.nombre.clone();

    v_flex()
        .id("tab-ajustes-org")
        .size_full()
        .overflow_y_scroll()
        .p_6()
        .gap_4()
        .when(puede_editar, |d| {
            d.child(
                v_flex()
                    .p_4()
                    .gap_3()
                    .rounded(cx.theme().radius)
                    .border_1()
                    .border_color(cx.theme().border)
                    .child(div().text_base().font_semibold().child("Personalización"))
                    .child(
                        h_flex()
                            .gap_3()
                            .child(
                                div()
                                    .size_10()
                                    .rounded_full()
                                    .flex_shrink_0()
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .font_semibold()
                                    .map(|av| match color_avatar {
                                        Some(c) => av.bg(c).text_color(gpui_kit::white()),
                                        None => av
                                            .bg(cx.theme().muted)
                                            .text_color(cx.theme().muted_foreground),
                                    })
                                    .child(inicial_texto(&org.nombre, 'O')),
                            )
                            .child(
                                v_flex()
                                    .flex_1()
                                    .min_w_0()
                                    .gap_0p5()
                                    .child(div().text_sm().font_medium().child(org.nombre.clone()))
                                    .when(!org.descripcion.trim().is_empty(), |col| {
                                        col.child(
                                            div()
                                                .text_xs()
                                                .text_color(cx.theme().muted_foreground)
                                                .child(org.descripcion.trim().to_string()),
                                        )
                                    }),
                            ),
                    )
                    .child(
                        Button::new("editar-org-ajustes")
                            .outline()
                            .small()
                            .icon(IconName::Pencil)
                            .label("Editar nombre, descripción y color")
                            .on_click(cx.listener(move |_, _, w, cx| {
                                let weak = cx.entity().downgrade();
                                abrir_dialogo_organizacion(Some(org_editar.clone()), weak, w, cx);
                            })),
                    ),
            )
        })
        .when(org.is_admin, |d| {
            d.child(
                v_flex()
                    .p_4()
                    .gap_3()
                    .rounded(cx.theme().radius)
                    .border_1()
                    .border_color(cx.theme().danger.opacity(0.4))
                    .child(
                        div()
                            .text_base()
                            .font_semibold()
                            .child("Eliminar organización"),
                    )
                    .child(
                        div()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .child("Deja de estar disponible para todos sus miembros."),
                    )
                    .child(
                        Button::new("eliminar-org-ajustes")
                            .danger()
                            .small()
                            .icon(IconName::Delete)
                            .label("Eliminar organización")
                            .on_click(cx.listener(move |this, _, w, cx| {
                                this.confirmar_eliminar_organizacion(org_id, &org_nombre, w, cx);
                            })),
                    ),
            )
        })
        .into_any_element()
}
