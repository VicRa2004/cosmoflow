//! Paleta de comandos (Ctrl+K / Cmd+K) con búsqueda global (`GET /api/busqueda`).

use std::rc::Rc;
use std::time::Duration;

use gpui_kit::assets::IconName;
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::{ActiveTheme, Icon, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;

use crate::espacio::{Comando, Espacio, Seccion};
use crate::modelos::ResultadosBusqueda;

const MIN_CARACTERES: usize = 2;
const DEBOUNCE_MS: u64 = 200;

#[derive(Clone)]
enum Accion {
    Comando(Comando),
    Tarea(i64),
    Nota(i64),
    Recordatorio(i64),
    Organizaciones,
}

#[derive(Clone)]
struct ElementoPaleta {
    etiqueta: SharedString,
    icono: IconName,
    grupo: &'static str,
    accion: Accion,
}

pub struct PaletaView {
    espacio: WeakEntity<Espacio>,
    comandos: Vec<(&'static str, IconName, Comando)>,
    busqueda: Entity<InputState>,
    resultados: Option<ResultadosBusqueda>,
    cargando: bool,
    error: Option<SharedString>,
    revision: u64,
    activo: usize,
    _sub: Subscription,
}

impl PaletaView {
    pub fn new(
        espacio: WeakEntity<Espacio>,
        comandos: Vec<(&'static str, IconName, Comando)>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let busqueda = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("Buscar tareas, notas, recordatorios, proyectos, comandos…")
        });
        let sub = cx.subscribe_in(&busqueda, window, |this, _, e, window, cx| {
            if matches!(e, InputEvent::Change) {
                this.al_cambiar_texto(window, cx);
            }
        });
        Self {
            espacio,
            comandos,
            busqueda,
            resultados: None,
            cargando: false,
            error: None,
            revision: 0,
            activo: 0,
            _sub: sub,
        }
    }

    pub fn input(&self) -> &Entity<InputState> {
        &self.busqueda
    }

    fn al_cambiar_texto(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.activo = 0;
        self.revision += 1;
        let revision = self.revision;
        let consulta = self.busqueda.read(cx).value().trim().to_string();
        if consulta.chars().count() < MIN_CARACTERES {
            self.cargando = false;
            self.error = None;
            self.resultados = None;
            cx.notify();
            return;
        }
        self.cargando = true;
        self.error = None;
        cx.notify();

        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            cx.background_spawn(async move {
                std::thread::sleep(Duration::from_millis(DEBOUNCE_MS));
            })
            .await;

            let sigue_vigente = this
                .read_with(cx, |v, _| v.revision == revision)
                .unwrap_or(false);
            if !sigue_vigente {
                return;
            }

            let ruta = format!("/busqueda?q={}", crate::api::codificar(&consulta));
            let res = cx
                .background_spawn(async move { api.get::<ResultadosBusqueda>(&ruta) })
                .await;

            this.update(cx, |this, cx| {
                if this.revision != revision {
                    return;
                }
                this.cargando = false;
                match res {
                    Ok(datos) => {
                        this.resultados = Some(datos);
                        this.activo = 0;
                    }
                    Err(e) => {
                        this.resultados = None;
                        this.error = Some(e.mensaje.into());
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn elementos(&self, cx: &App) -> Vec<ElementoPaleta> {
        let filtro = self.busqueda.read(cx).value().trim().to_lowercase();
        let mut lista = Vec::new();

        for (etiqueta, icono, comando) in &self.comandos {
            if filtro.is_empty() || etiqueta.to_lowercase().contains(&filtro) {
                lista.push(ElementoPaleta {
                    etiqueta: (*etiqueta).into(),
                    icono: *icono,
                    grupo: "Comandos",
                    accion: Accion::Comando(Rc::clone(comando)),
                });
            }
        }

        if let Some(res) = &self.resultados {
            for t in &res.tareas {
                lista.push(ElementoPaleta {
                    etiqueta: t.titulo.clone().into(),
                    icono: IconName::ListTodo,
                    grupo: "Tareas",
                    accion: Accion::Tarea(t.id),
                });
            }
            for n in &res.notas {
                lista.push(ElementoPaleta {
                    etiqueta: n.titulo.clone().into(),
                    icono: IconName::StickyNote,
                    grupo: "Notas",
                    accion: Accion::Nota(n.id),
                });
            }
            for r in &res.recordatorios {
                lista.push(ElementoPaleta {
                    etiqueta: r.titulo.clone().into(),
                    icono: IconName::AlarmClock,
                    grupo: "Recordatorios",
                    accion: Accion::Recordatorio(r.id),
                });
            }
            for p in &res.proyectos {
                lista.push(ElementoPaleta {
                    etiqueta: p.nombre.clone().into(),
                    icono: IconName::Folder,
                    grupo: "Proyectos",
                    accion: Accion::Organizaciones,
                });
            }
            for e in &res.equipos {
                lista.push(ElementoPaleta {
                    etiqueta: e.nombre.clone().into(),
                    icono: IconName::Users,
                    grupo: "Equipos",
                    accion: Accion::Organizaciones,
                });
            }
        }

        lista
    }

    fn ejecutar(&self, accion: Accion, window: &mut Window, cx: &mut Context<Self>) {
        window.close_dialog(cx);
        let _ = self.espacio.update(cx, |espacio, cx| match accion {
            Accion::Comando(cmd) => cmd(espacio, window, cx),
            Accion::Tarea(id) => {
                espacio.ir(Seccion::Tareas, cx);
                espacio
                    .tareas(window, cx)
                    .update(cx, |v, cx| v.abrir_por_id(id, window, cx));
            }
            Accion::Nota(id) => {
                espacio.ir(Seccion::Notas, cx);
                espacio
                    .notas(window, cx)
                    .update(cx, |v, cx| v.seleccionar(id, window, cx));
            }
            Accion::Recordatorio(id) => {
                espacio.ir(Seccion::Recordatorios, cx);
                espacio
                    .recordatorios(window, cx)
                    .update(cx, |v, cx| v.abrir_por_id(id, window, cx));
            }
            Accion::Organizaciones => {
                espacio.ir(Seccion::Organizaciones, cx);
            }
        });
    }
}

impl Render for PaletaView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let items = self.elementos(cx);
        let total = items.len();
        let indice = if total == 0 {
            0
        } else {
            self.activo.min(total - 1)
        };
        let items_tecla = items.clone();

        let mut filas: Vec<AnyElement> = Vec::new();
        let mut grupo_actual: Option<&'static str> = None;
        for (i, item) in items.into_iter().enumerate() {
            if grupo_actual != Some(item.grupo) {
                grupo_actual = Some(item.grupo);
                filas.push(
                    div()
                        .px_3()
                        .pt_2()
                        .pb_1()
                        .text_xs()
                        .font_semibold()
                        .text_color(cx.theme().muted_foreground)
                        .child(item.grupo)
                        .into_any_element(),
                );
            }
            let seleccionado = i == indice;
            let accion = item.accion;
            filas.push(
                h_flex()
                    .id(("paleta-item", i))
                    .mx_2()
                    .px_2p5()
                    .py_1p5()
                    .gap_2p5()
                    .rounded_md()
                    .cursor_pointer()
                    .when(seleccionado, |d| d.bg(cx.theme().accent))
                    .hover(|d| d.bg(cx.theme().accent))
                    .on_mouse_move(cx.listener(move |this, _, _, cx| {
                        if this.activo != i {
                            this.activo = i;
                            cx.notify();
                        }
                    }))
                    .on_click(cx.listener(move |this, _, window, cx| {
                        this.ejecutar(accion.clone(), window, cx);
                    }))
                    .child(
                        Icon::new(item.icono)
                            .small()
                            .text_color(cx.theme().muted_foreground),
                    )
                    .child(
                        div()
                            .flex_1()
                            .truncate()
                            .text_sm()
                            .text_color(cx.theme().foreground)
                            .child(item.etiqueta),
                    )
                    .into_any_element(),
            );
        }

        v_flex()
            .w_full()
            .capture_key_down(cx.listener(move |this, e: &KeyDownEvent, window, cx| {
                match e.keystroke.key.as_str() {
                    "escape" => {
                        window.close_dialog(cx);
                    }
                    "up" if !items_tecla.is_empty() => {
                        cx.stop_propagation();
                        this.activo = if indice == 0 {
                            items_tecla.len() - 1
                        } else {
                            indice - 1
                        };
                        cx.notify();
                    }
                    "down" if !items_tecla.is_empty() => {
                        cx.stop_propagation();
                        this.activo = (indice + 1) % items_tecla.len();
                        cx.notify();
                    }
                    "enter" => {
                        if let Some(item) = items_tecla.get(indice) {
                            cx.stop_propagation();
                            this.ejecutar(item.accion.clone(), window, cx);
                        }
                    }
                    _ => {}
                }
            }))
            .child(
                div()
                    .p_2()
                    .border_b_1()
                    .border_color(cx.theme().border)
                    .child(
                        Input::new(&self.busqueda)
                            .cleanable(true)
                            .when(self.cargando, |i| i.suffix(Spinner::new().small())),
                    ),
            )
            .when_some(self.error.clone(), |d, err| {
                d.child(
                    div()
                        .px_3()
                        .py_2()
                        .text_xs()
                        .text_color(cx.theme().danger)
                        .child(err),
                )
            })
            .child(
                div()
                    .id("paleta-lista")
                    .max_h(px(360.))
                    .overflow_y_scroll()
                    .py_1()
                    .children(filas)
                    .when(total == 0 && !self.cargando, |d| {
                        d.child(
                            div()
                                .px_3()
                                .py_6()
                                .text_center()
                                .text_sm()
                                .text_color(cx.theme().muted_foreground)
                                .child("Sin resultados"),
                        )
                    }),
            )
    }
}
