//! Ventanita para crear una tarea personal con solo el título, sin abrir la ventana principal.
//! La abre el atajo global (`sistema::linux`) o el enlace `cosmoflow://tarea/rapida`.

use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    input::{Input, InputEvent, InputState},
    spinner::Spinner,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde_json::json;

use crate::modelos::Tarea;

/// Ventana abierta, para no duplicarla si el atajo se pulsa dos veces.
struct Abierta(AnyWindowHandle);
impl Global for Abierta {}

pub fn abrir(cx: &mut App) {
    if let Some(ventana) = cx.try_global::<Abierta>().map(|a| a.0)
        && ventana
            .update(cx, |_, window, _| window.activate_window())
            .is_ok()
    {
        return;
    }
    let opciones = WindowOptions {
        window_bounds: Some(WindowBounds::centered(None, size(px(520.), px(132.)), cx)),
        titlebar: Some(TitlebarOptions {
            title: Some("Tarea rápida".into()),
            ..Default::default()
        }),
        is_resizable: false,
        app_id: Some("com.cosmoflow.desktop".into()),
        ..Default::default()
    };
    let tarea = gpui_kit::open_window(opciones, cx, |window, cx| {
        cx.new(|cx| TareaRapida::new(window, cx))
    });
    cx.spawn(async move |cx| {
        if let Ok((ventana, _)) = tarea.await {
            cx.update(|cx| cx.set_global(Abierta(ventana)));
        }
    })
    .detach();
}

struct TareaRapida {
    titulo: Entity<InputState>,
    guardando: bool,
    error: Option<SharedString>,
    _suscripcion: Subscription,
}

impl TareaRapida {
    fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let titulo = cx.new(|cx| InputState::new(window, cx).placeholder("¿Qué hay que hacer?"));
        let _suscripcion = cx.subscribe_in(&titulo, window, |this, _, e, window, cx| {
            if matches!(e, InputEvent::PressEnter { .. }) {
                this.guardar(window, cx);
            }
        });
        titulo.read(cx).focus_handle(cx).focus(window, cx);
        Self {
            titulo,
            guardando: false,
            error: None,
            _suscripcion,
        }
    }

    fn guardar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let titulo = self.titulo.read(cx).value().trim().to_string();
        if titulo.is_empty() || self.guardando {
            return;
        }
        self.guardando = true;
        self.error = None;
        cx.notify();
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    api.post::<Tarea>("/tareas", json!({ "titulo": titulo }))
                })
                .await;
            this.update_in(cx, |this, window, cx| match r {
                Ok(tarea) => {
                    cx.show_system_notification(SystemNotification {
                        tag: format!("cosmoflow-tarea-rapida-{}", tarea.id).into(),
                        title: "Tarea creada".into(),
                        body: tarea.titulo.into(),
                        actions: Vec::new(),
                    });
                    window.remove_window();
                }
                Err(e) => {
                    this.guardando = false;
                    this.error = Some(e.mensaje.into());
                    cx.notify();
                }
            })
            .ok();
        })
        .detach();
    }
}

impl Render for TareaRapida {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        v_flex()
            .size_full()
            .p_4()
            .gap_2()
            .justify_center()
            .bg(cx.theme().background)
            // En captura: el Input se queda con Escape si le llega primero.
            .capture_key_down(cx.listener(|_, e: &KeyDownEvent, window, _| {
                if e.keystroke.key == "escape" {
                    window.remove_window();
                }
            }))
            .child(
                Input::new(&self.titulo)
                    .large()
                    .disabled(self.guardando)
                    .when(self.guardando, |i| i.suffix(Spinner::new().small())),
            )
            .child(
                div()
                    .text_xs()
                    .text_color(if self.error.is_some() {
                        cx.theme().danger
                    } else {
                        cx.theme().muted_foreground
                    })
                    .child(
                        self.error.clone().unwrap_or_else(|| {
                            "Enter crea la tarea en Personal · Esc cierra".into()
                        }),
                    ),
            )
    }
}
