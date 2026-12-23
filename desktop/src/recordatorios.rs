//! Recordatorios independientes (personales o de organización): lista con filtros, alta, edición,
//! pausar/activar y enviar a la papelera. Mismas opciones que `frontend/src/modules/recordatorios`.

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    alert::Alert,
    button::{Button, ButtonVariant, ButtonVariants as _},
    date_picker::{DatePicker, DatePickerState},
    dialog::DialogButtonProps,
    input::{Input, InputState},
    notification::Notification,
    select::{Select, SelectState},
    spinner::Spinner,
    tab::TabBar,
    tag::Tag,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde_json::{Value, json};

use crate::eventos::{Recurso, al_cambiar};
use crate::modelos::{Organizacion, Pagina, Recordatorio};

/// (valor de la API, etiqueta)
const REPETICIONES: [(&str, &str); 5] = [
    ("una_vez", "Una vez"),
    ("diaria", "Diaria"),
    ("semanal", "Semanal"),
    ("mensual", "Mensual"),
    ("anual", "Anual"),
];
const DIAS: [(u8, &str); 7] = [
    (1, "Lun"),
    (2, "Mar"),
    (3, "Mié"),
    (4, "Jue"),
    (5, "Vie"),
    (6, "Sáb"),
    (7, "Dom"),
];
/// (valor de `?estado=`, etiqueta); el primero no filtra.
const ESTADOS: [(&str, &str); 4] = [
    ("", "Todos"),
    ("activo", "Activos"),
    ("pausado", "Pausados"),
    ("terminado", "Terminados"),
];
/// (valor de `?ambito=`, etiqueta); el primero no filtra.
const AMBITOS: [(&str, &str); 3] = [
    ("", "Todos"),
    ("personal", "Personales"),
    ("organizacion", "Organización"),
];

pub struct RecordatoriosView {
    recordatorios: Vec<Recordatorio>,
    /// Para elegir el ámbito al crear uno.
    organizaciones: Vec<Organizacion>,
    estado: usize,
    ambito: usize,
    cargando: bool,
    error: Option<SharedString>,
    revision: u64,
    _cambios: Subscription,
}

impl RecordatoriosView {
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let mut vista = Self {
            recordatorios: Vec::new(),
            organizaciones: Vec::new(),
            estado: 0,
            ambito: 0,
            cargando: false,
            error: None,
            revision: 0,
            _cambios: al_cambiar(Recurso::Recordatorios, window, cx, Self::refrescar),
        };
        vista.cargar(window, cx);
        vista
    }

    pub fn cargar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.pedir(false, window, cx);
    }

    fn refrescar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.pedir(!self.cargando, window, cx);
    }

    fn pedir(&mut self, silenciosa: bool, window: &mut Window, cx: &mut Context<Self>) {
        self.revision += 1;
        let revision = self.revision;
        if !silenciosa {
            self.cargando = true;
            self.error = None;
        }
        cx.notify();

        // shortcut: los 100 primeros, sin paginar; paginar si alguien llega a más.
        let mut ruta = "/recordatorios?limite=100".to_string();
        if !ESTADOS[self.estado].0.is_empty() {
            ruta.push_str(&format!("&estado={}", ESTADOS[self.estado].0));
        }
        if !AMBITOS[self.ambito].0.is_empty() {
            ruta.push_str(&format!("&ambito={}", AMBITOS[self.ambito].0));
        }
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    let lista = api.get::<Pagina<Recordatorio>>(&ruta)?.datos;
                    let orgs = api
                        .get::<Pagina<Organizacion>>("/organizaciones?limite=50")
                        .map(|p| p.datos)
                        .unwrap_or_default();
                    Ok::<_, crate::api::ErrorApi>((lista, orgs))
                })
                .await;
            this.update(cx, |this, cx| {
                if this.revision != revision {
                    return;
                }
                this.cargando = false;
                match r {
                    Ok((lista, orgs)) => {
                        this.error = None;
                        this.recordatorios = lista;
                        this.organizaciones = orgs;
                    }
                    Err(e) if !silenciosa => this.error = Some(e.mensaje.into()),
                    Err(_) => {}
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    pub fn abrir_por_id(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        let vista = cx.entity().downgrade();
        cx.spawn_in(window, async move |_, cx| {
            let r = cx
                .background_spawn(async move {
                    api.get::<Recordatorio>(&format!("/recordatorios/{id}"))
                })
                .await;
            cx.update(|window, cx| match r {
                Ok(rec) if rec.puede_editar => {
                    vista
                        .update(cx, |v, cx| v.abrir_formulario(Some(rec), window, cx))
                        .ok();
                }
                Ok(rec) => {
                    window.push_notification(
                        Notification::info(format!("Recordatorio: {}", rec.titulo)),
                        cx,
                    );
                }
                Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
            })
            .ok();
        })
        .detach();
    }

    pub fn abrir_formulario(
        &mut self,
        inicial: Option<Recordatorio>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let id = inicial.as_ref().map(|r| r.id);
        let organizaciones = self.organizaciones.clone();
        let formulario =
            cx.new(|cx| FormularioRecordatorio::new(inicial, &organizaciones, window, cx));
        let vista = cx.entity().downgrade();
        let guardar = {
            let formulario = formulario.clone();
            move |window: &mut Window, cx: &mut App| -> bool {
                let cuerpo = match formulario.read(cx).cuerpo(&organizaciones, cx) {
                    Ok(c) => c,
                    Err(mensaje) => {
                        window.push_notification(Notification::error(mensaje), cx);
                        return false;
                    }
                };
                vista
                    .update(cx, |v, cx| v.guardar(id, cuerpo, window, cx))
                    .ok();
                true
            }
        };
        window.open_dialog(cx, move |dialog, _, _| {
            let guardar = guardar.clone();
            dialog
                .title(if id.is_some() {
                    "Editar recordatorio"
                } else {
                    "Nuevo recordatorio"
                })
                .w(px(520.))
                .child(formulario.clone())
                .button_props(
                    DialogButtonProps::default()
                        .ok_text("Guardar")
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| guardar(window, cx))
        });
    }

    fn guardar(
        &mut self,
        id: Option<i64>,
        cuerpo: Value,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    match id {
                        Some(id) => {
                            api.put::<Recordatorio>(&format!("/recordatorios/{id}"), cuerpo)
                        }
                        None => api.post::<Recordatorio>("/recordatorios", cuerpo),
                    }
                })
                .await;
            this.update_in(cx, |this, window, cx| match r {
                Ok(_) => {
                    let texto = if id.is_some() {
                        "Recordatorio actualizado."
                    } else {
                        "Recordatorio creado."
                    };
                    window.push_notification(Notification::success(texto), cx);
                    this.cargar(window, cx);
                }
                Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
            })
            .ok();
        })
        .detach();
    }

    /// Pausar o activar: el backend devuelve el recordatorio ya actualizado.
    fn cambiar_estado(
        &mut self,
        id: i64,
        activar: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        let accion = if activar { "activar" } else { "pausar" };
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    api.post::<Recordatorio>(&format!("/recordatorios/{id}/{accion}"), json!({}))
                })
                .await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(nuevo) => {
                        if let Some(r) = this.recordatorios.iter_mut().find(|r| r.id == id) {
                            *r = nuevo;
                        }
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn confirmar_eliminar(
        &mut self,
        r: &Recordatorio,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        let id = r.id;
        let titulo = r.titulo.clone();
        window.open_alert_dialog(cx, move |dialog, _, _| {
            let vista = vista.clone();
            dialog
                .title("¿Enviar recordatorio a la papelera?")
                .child(format!("«{titulo}» pasará a la papelera durante 30 días."))
                .button_props(
                    DialogButtonProps::default()
                        .ok_text("Enviar a la papelera")
                        .ok_variant(ButtonVariant::Danger)
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    vista.update(cx, |v, cx| v.eliminar(id, window, cx)).ok();
                    true
                })
        });
    }

    fn eliminar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.delete(&format!("/recordatorios/{id}")) })
                .await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(()) => {
                        this.recordatorios.retain(|r| r.id != id);
                        window.push_notification(
                            Notification::success("Recordatorio enviado a la papelera."),
                            cx,
                        );
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn tarjeta(&self, r: &Recordatorio, cx: &mut Context<Self>) -> impl IntoElement {
        let id = r.id;
        let estado = match r.estado.as_str() {
            "activo" => Tag::success().small().child("Activo"),
            "pausado" => Tag::warning().small().child("Pausado"),
            _ => Tag::secondary().small().child("Terminado"),
        };
        let ambito = match &r.organizacion_nombre {
            Some(org) => org.clone(),
            None => "Personal".into(),
        };
        let cuando = match formatear_proxima(r.proxima_ocurrencia.as_deref(), &r.zona_horaria) {
            Some(p) => format!("Próximo: {p} ({})", r.zona_horaria),
            None => format!("{} {} ({})", r.fecha_inicio, r.hora_local, r.zona_horaria),
        };
        let destinatarios = r.organizacion_id.map(|_| {
            if r.para_todos {
                "Toda la organización".to_string()
            } else {
                r.destinatarios
                    .iter()
                    .map(|d| d.nombre.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            }
        });
        let editar = r.clone();
        let eliminar = r.clone();
        let activo = r.estado == "activo";

        h_flex()
            .id(("recordatorio", id as u64))
            .gap_3()
            .px_4()
            .py_3()
            .rounded(cx.theme().radius)
            .border_1()
            .border_color(cx.theme().border.opacity(0.6))
            .child(
                v_flex()
                    .flex_1()
                    .min_w_0()
                    .gap_1()
                    .child(
                        h_flex()
                            .gap_2()
                            .child(
                                div()
                                    .text_sm()
                                    .font_medium()
                                    .truncate()
                                    .child(r.titulo.clone()),
                            )
                            .child(estado)
                            .child(Tag::secondary().small().outline().child(ambito)),
                    )
                    .when(!r.descripcion.is_empty(), |d| {
                        d.child(
                            div()
                                .text_xs()
                                .text_color(cx.theme().muted_foreground)
                                .line_clamp(2)
                                .child(r.descripcion.clone()),
                        )
                    })
                    .child(
                        h_flex()
                            .flex_wrap()
                            .gap_x_4()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .child(
                                h_flex()
                                    .gap_1()
                                    .child(Icon::new(IconName::AlarmClock).xsmall())
                                    .child(cuando),
                            )
                            .child(
                                h_flex()
                                    .gap_1()
                                    .child(Icon::new(IconName::Repeat).xsmall())
                                    .child(formatear_repeticion(r)),
                            )
                            .when_some(destinatarios, |d, txt| {
                                d.child(
                                    h_flex()
                                        .gap_1()
                                        .child(Icon::new(IconName::Users).xsmall())
                                        .child(txt),
                                )
                            }),
                    ),
            )
            .when(r.puede_editar, |d| {
                d.child(
                    Button::new(("pausar-recordatorio", id as u64))
                        .ghost()
                        .small()
                        .icon(if activo {
                            IconName::Pause
                        } else {
                            IconName::Play
                        })
                        .label(if activo { "Pausar" } else { "Activar" })
                        .on_click(cx.listener(move |this, _, window, cx| {
                            this.cambiar_estado(id, !activo, window, cx)
                        })),
                )
                .child(
                    Button::new(("editar-recordatorio", id as u64))
                        .ghost()
                        .small()
                        .icon(IconName::Pencil)
                        .label("Editar")
                        .on_click(cx.listener(move |this, _, window, cx| {
                            this.abrir_formulario(Some(editar.clone()), window, cx)
                        })),
                )
                .child(
                    Button::new(("eliminar-recordatorio", id as u64))
                        .ghost()
                        .small()
                        .icon(IconName::Trash)
                        .tooltip("Enviar a la papelera")
                        .on_click(cx.listener(move |this, _, window, cx| {
                            this.confirmar_eliminar(&eliminar, window, cx)
                        })),
                )
            })
    }
}

impl Render for RecordatoriosView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let tarjetas: Vec<AnyElement> = self
            .recordatorios
            .iter()
            .map(|r| self.tarjeta(r, cx).into_any_element())
            .collect();

        v_flex()
            .size_full()
            .child(
                h_flex()
                    .px_6()
                    .py_4()
                    .gap_3()
                    .border_b_1()
                    .border_color(cx.theme().border)
                    .child(
                        v_flex()
                            .flex_1()
                            .min_w_0()
                            .gap_0p5()
                            .child(div().text_lg().font_semibold().child("Recordatorios"))
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(cx.theme().muted_foreground)
                                    .child("Avisos para pagos, renovaciones, reuniones o cualquier fecha clave."),
                            ),
                    )
                    .child(
                        Button::new("nuevo-recordatorio")
                            .primary()
                            .small()
                            .icon(IconName::Plus)
                            .label("Nuevo recordatorio")
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.abrir_formulario(None, window, cx)
                            })),
                    )
                    .child(
                        Button::new("recargar-recordatorios")
                            .ghost()
                            .small()
                            .icon(IconName::RefreshCw)
                            .tooltip("Recargar")
                            .on_click(cx.listener(|this, _, window, cx| this.cargar(window, cx))),
                    ),
            )
            .child(
                h_flex()
                    .px_6()
                    .py_3()
                    .gap_4()
                    .child(
                        TabBar::new("filtro-ambito-recordatorios")
                            .segmented()
                            .small()
                            .selected_index(self.ambito)
                            .children(AMBITOS.map(|(_, e)| e))
                            .on_click(cx.listener(|this, i: &usize, window, cx| {
                                this.ambito = *i;
                                this.cargar(window, cx);
                            })),
                    )
                    .child(
                        TabBar::new("filtro-estado-recordatorios")
                            .segmented()
                            .small()
                            .selected_index(self.estado)
                            .children(ESTADOS.map(|(_, e)| e))
                            .on_click(cx.listener(|this, i: &usize, window, cx| {
                                this.estado = *i;
                                this.cargar(window, cx);
                            })),
                    ),
            )
            .child(
                v_flex()
                    .id("lista-recordatorios")
                    .flex_1()
                    .min_h_0()
                    .overflow_y_scroll()
                    .px_6()
                    .pb_6()
                    .gap_2()
                    .map(|d| match (&self.error, self.cargando, tarjetas.is_empty()) {
                        (Some(e), _, _) => d.child(Alert::error("error-recordatorios", e.clone())),
                        (None, true, true) => {
                            d.child(div().py_12().flex().justify_center().child(Spinner::new()))
                        }
                        (None, false, true) => d.child(
                            v_flex()
                                .py_12()
                                .gap_2()
                                .items_center()
                                .text_color(cx.theme().muted_foreground)
                                .child(Icon::new(IconName::Bell).size_6())
                                .child(div().text_sm().font_medium().child("No hay recordatorios"))
                                .child(div().text_xs().child(
                                    "Crea uno para recibir un aviso a la hora indicada, una vez o de forma periódica.",
                                )),
                        ),
                        _ => d.children(tarjetas),
                    }),
            )
    }
}

/// Campos del diálogo. Es una entidad para que cambiar la repetición repinte el formulario.
struct FormularioRecordatorio {
    titulo: Entity<InputState>,
    descripcion: Entity<InputState>,
    fecha: Entity<DatePickerState>,
    hora: Entity<InputState>,
    intervalo: Entity<InputState>,
    /// Solo al crear: «Personal» y luego cada organización (el ámbito no se cambia al editar).
    ambito: Option<Entity<SelectState<Vec<SharedString>>>>,
    repeticion: usize,
    dias: Vec<u8>,
    /// Al editar se conserva su zona; al crear, la del sistema.
    zona: String,
}

impl FormularioRecordatorio {
    fn new(
        inicial: Option<Recordatorio>,
        organizaciones: &[Organizacion],
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let r = inicial.as_ref();
        let texto = |valor: String,
                     placeholder: &'static str,
                     window: &mut Window,
                     cx: &mut Context<Self>| {
            cx.new(|cx| {
                InputState::new(window, cx)
                    .placeholder(placeholder)
                    .default_value(valor)
            })
        };
        let titulo = texto(
            r.map(|r| r.titulo.clone()).unwrap_or_default(),
            "Ej.: Pagar internet, renovar dominio",
            window,
            cx,
        );
        let descripcion = texto(
            r.map(|r| r.descripcion.clone()).unwrap_or_default(),
            "Detalles adicionales para el aviso…",
            window,
            cx,
        );
        let hora = texto(
            r.map(|r| r.hora_local.clone())
                .unwrap_or_else(|| "09:00".into()),
            "HH:MM",
            window,
            cx,
        );
        let intervalo = texto(
            r.map(|r| r.intervalo.to_string())
                .unwrap_or_else(|| "1".into()),
            "1",
            window,
            cx,
        );
        let fecha_inicial = r
            .and_then(|r| r.fecha_inicio.get(..10)?.parse::<jiff::civil::Date>().ok())
            .unwrap_or_else(|| jiff::ZonedDateTime::now().date());
        let fecha = cx.new(|cx| {
            let mut s = DatePickerState::new(window, cx);
            s.set_date(fecha_inicial, window, cx);
            s
        });
        let ambito = inicial.is_none().then(|| {
            let opciones: Vec<SharedString> = std::iter::once("Personal (solo para mí)".into())
                .chain(
                    organizaciones
                        .iter()
                        .map(|o| format!("{} (toda la organización)", o.nombre).into()),
                )
                .collect();
            cx.new(|cx| SelectState::new(opciones, Some(IndexPath::default()), window, cx))
        });
        titulo.read(cx).focus_handle(cx).focus(window, cx);
        Self {
            titulo,
            descripcion,
            fecha,
            hora,
            intervalo,
            ambito,
            repeticion: r
                .and_then(|r| {
                    REPETICIONES
                        .iter()
                        .position(|(v, _)| *v == r.tipo_repeticion)
                })
                .unwrap_or(0),
            dias: r.map(|r| r.dias_semana.clone()).unwrap_or_default(),
            zona: r.map(|r| r.zona_horaria.clone()).unwrap_or_else(|| {
                jiff::tz::TimeZone::system()
                    .iana_name()
                    .unwrap_or("UTC")
                    .to_string()
            }),
        }
    }

    /// Cuerpo para POST (con ámbito) o PUT (sin él), o el mensaje de error de validación.
    fn cuerpo(&self, organizaciones: &[Organizacion], cx: &App) -> Result<Value, &'static str> {
        let fecha = self
            .fecha
            .read(cx)
            .date()
            .start()
            .map(|d| d.to_string())
            .ok_or("Elige la fecha.")?;
        let mut cuerpo = cuerpo_recordatorio(
            &self.titulo.read(cx).value(),
            &self.descripcion.read(cx).value(),
            &fecha,
            &self.hora.read(cx).value(),
            self.repeticion,
            &self.intervalo.read(cx).value(),
            &self.dias,
        )?;
        cuerpo["zonaHoraria"] = json!(self.zona);
        if let Some(ambito) = &self.ambito {
            let fila = ambito.read(cx).selected_index(cx).map_or(0, |i| i.row);
            if let Some(org) = fila.checked_sub(1).and_then(|i| organizaciones.get(i)) {
                cuerpo["organizacionId"] = json!(org.id);
                cuerpo["paraTodos"] = json!(true);
            }
        }
        Ok(cuerpo)
    }

    fn campo(etiqueta: &'static str, cx: &App) -> Div {
        v_flex().gap_1p5().flex_1().child(
            div()
                .text_sm()
                .font_medium()
                .text_color(cx.theme().foreground)
                .child(etiqueta),
        )
    }
}

impl Render for FormularioRecordatorio {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let (tipo, _) = REPETICIONES[self.repeticion];
        v_flex()
            .gap_4()
            .child(Self::campo("Título", cx).child(Input::new(&self.titulo)))
            .child(Self::campo("Descripción (opcional)", cx).child(Input::new(&self.descripcion)))
            .when_some(self.ambito.clone(), |d, ambito| {
                d.child(Self::campo("Ámbito", cx).child(Select::new(&ambito)))
            })
            .child(
                h_flex()
                    .gap_3()
                    .child(Self::campo("Fecha", cx).child(DatePicker::new(&self.fecha)))
                    .child(Self::campo("Hora", cx).child(Input::new(&self.hora)))
                    .child(
                        Self::campo("Zona horaria", cx).child(
                            div()
                                .text_sm()
                                .py_1p5()
                                .text_color(cx.theme().muted_foreground)
                                .child(self.zona.clone()),
                        ),
                    ),
            )
            .child(
                Self::campo("Repetición", cx).child(
                    TabBar::new("recordatorio-repeticion")
                        .segmented()
                        .small()
                        .selected_index(self.repeticion)
                        .children(REPETICIONES.map(|(_, e)| e))
                        .on_click(cx.listener(|this, i: &usize, _, cx| {
                            this.repeticion = *i;
                            cx.notify();
                        })),
                ),
            )
            .when(tipo != "una_vez", |d| {
                d.child(
                    Self::campo("Cada cuántos (días, semanas, meses o años)", cx)
                        .child(div().w(px(120.)).child(Input::new(&self.intervalo))),
                )
            })
            .when(tipo == "semanal", |d| {
                d.child(
                    Self::campo("Días", cx).child(h_flex().gap_1().children(DIAS.map(
                        |(n, etiqueta)| {
                            let activo = self.dias.contains(&n);
                            Button::new(("dia-semana", n as u64))
                                .small()
                                .label(etiqueta)
                                .when(activo, |b| b.primary())
                                .when(!activo, |b| b.outline())
                                .on_click(cx.listener(move |this, _, _, cx| {
                                    if let Some(i) = this.dias.iter().position(|d| *d == n) {
                                        this.dias.remove(i);
                                    } else {
                                        this.dias.push(n);
                                        this.dias.sort_unstable();
                                    }
                                    cx.notify();
                                }))
                        },
                    ))),
                )
            })
    }
}

/// Valida los campos y arma el cuerpo común de crear y editar.
fn cuerpo_recordatorio(
    titulo: &str,
    descripcion: &str,
    fecha: &str,
    hora: &str,
    repeticion: usize,
    intervalo: &str,
    dias: &[u8],
) -> Result<Value, &'static str> {
    let titulo = titulo.trim();
    if titulo.is_empty() {
        return Err("El título es obligatorio.");
    }
    let hora = hora.trim();
    let hora_valida = hora
        .split_once(':')
        .and_then(|(h, m)| Some((h.parse::<u8>().ok()?, m.parse::<u8>().ok()?, m.len())))
        .is_some_and(|(h, m, largo)| h < 24 && m < 60 && largo == 2 && hora.len() == 5);
    if !hora_valida {
        return Err("La hora va como HH:MM (24 h), por ejemplo 09:00.");
    }
    let (tipo, _) = REPETICIONES
        .get(repeticion)
        .ok_or("Repetición no válida.")?;
    let intervalo: i64 = if *tipo == "una_vez" {
        1
    } else {
        match intervalo.trim().parse() {
            Ok(n) if n >= 1 => n,
            _ => return Err("«Cada cuántos» debe ser un número mayor que 0."),
        }
    };
    if *tipo == "semanal" && dias.is_empty() {
        return Err("Elige al menos un día de la semana.");
    }
    Ok(json!({
        "titulo": titulo,
        "descripcion": descripcion.trim(),
        "fechaInicio": fecha,
        "horaLocal": hora,
        "tipoRepeticion": tipo,
        "intervalo": intervalo,
        "diasSemana": if *tipo == "semanal" { dias } else { &[] },
    }))
}

/// Igual que `formatearRepeticion` de la web.
fn formatear_repeticion(r: &Recordatorio) -> String {
    let n = r.intervalo;
    let base = match r.tipo_repeticion.as_str() {
        "diaria" if n == 1 => "Cada día".to_string(),
        "diaria" => format!("Cada {n} días"),
        "semanal" => {
            let prefijo = if n == 1 {
                "Cada semana".to_string()
            } else {
                format!("Cada {n} semanas")
            };
            let mut dias = r.dias_semana.clone();
            dias.sort_unstable();
            let dias: Vec<&str> = dias
                .iter()
                .filter_map(|d| DIAS.iter().find(|(n, _)| n == d).map(|(_, e)| *e))
                .collect();
            if dias.is_empty() {
                prefijo
            } else {
                format!("{prefijo} · {}", dias.join(", "))
            }
        }
        "mensual" => {
            let dia = r
                .fecha_inicio
                .get(8..10)
                .and_then(|d| d.parse::<u8>().ok())
                .unwrap_or(1);
            if n == 1 {
                format!("Cada mes · día {dia}")
            } else {
                format!("Cada {n} meses · día {dia}")
            }
        }
        "anual" if n == 1 => "Cada año".to_string(),
        "anual" => format!("Cada {n} años"),
        _ => return "Una sola vez".to_string(),
    };
    match (&r.fecha_fin, r.max_repeticiones) {
        (Some(fin), _) => format!("{base} · hasta {fin}"),
        (None, Some(max)) => format!("{base} · {max} veces"),
        _ => base,
    }
}

/// Próxima ocurrencia (instante ISO) en la zona del recordatorio: «03/12/2026 09:00».
fn formatear_proxima(iso: Option<&str>, zona: &str) -> Option<String> {
    let instante: jiff::Timestamp = iso?.parse().ok()?;
    let tz = jiff::tz::TimeZone::get(zona).unwrap_or(jiff::tz::TimeZone::UTC);
    Some(
        instante
            .to_zoned_datetime(tz)
            .strftime("%d/%m/%Y %H:%M")
            .to_string(),
    )
}

#[cfg(test)]
mod tests {
    use super::{Recordatorio, cuerpo_recordatorio, formatear_proxima, formatear_repeticion};
    use serde_json::json;

    fn recordatorio(tipo: &str, intervalo: i64, dias: Vec<u8>) -> Recordatorio {
        Recordatorio {
            id: 1,
            titulo: "Pagar".into(),
            descripcion: String::new(),
            estado: "activo".into(),
            organizacion_id: None,
            organizacion_nombre: None,
            para_todos: false,
            destinatarios: vec![],
            zona_horaria: "UTC".into(),
            fecha_inicio: "2026-12-05".into(),
            hora_local: "09:00".into(),
            tipo_repeticion: tipo.into(),
            intervalo,
            dias_semana: dias,
            fecha_fin: None,
            max_repeticiones: None,
            proxima_ocurrencia: None,
            puede_editar: true,
        }
    }

    #[test]
    fn valida_y_arma_el_cuerpo() {
        let ok = |hora, rep, int, dias: &[u8]| {
            cuerpo_recordatorio("Pagar", "", "2026-12-05", hora, rep, int, dias)
        };
        assert!(cuerpo_recordatorio(" ", "", "2026-12-05", "09:00", 0, "1", &[]).is_err());
        assert!(ok("9:00", 0, "1", &[]).is_err());
        assert!(ok("24:00", 0, "1", &[]).is_err());
        assert!(ok("09:00", 1, "0", &[]).is_err());
        assert!(ok("09:00", 2, "1", &[]).is_err(), "semanal sin días");
        let c = ok("09:00", 2, "2", &[1, 3]).unwrap();
        assert_eq!(c["tipoRepeticion"], "semanal");
        assert_eq!(c["intervalo"], 2);
        assert_eq!(c["diasSemana"], json!([1, 3]));
        // «Una vez» ignora el intervalo escrito.
        assert_eq!(ok("23:59", 0, "x", &[]).unwrap()["intervalo"], 1);
    }

    #[test]
    fn formatea_repeticion_como_la_web() {
        assert_eq!(
            formatear_repeticion(&recordatorio("una_vez", 1, vec![])),
            "Una sola vez"
        );
        assert_eq!(
            formatear_repeticion(&recordatorio("diaria", 3, vec![])),
            "Cada 3 días"
        );
        assert_eq!(
            formatear_repeticion(&recordatorio("semanal", 1, vec![5, 1])),
            "Cada semana · Lun, Vie"
        );
        assert_eq!(
            formatear_repeticion(&recordatorio("mensual", 1, vec![])),
            "Cada mes · día 5"
        );
        let mut r = recordatorio("anual", 1, vec![]);
        r.max_repeticiones = Some(3);
        assert_eq!(formatear_repeticion(&r), "Cada año · 3 veces");
    }

    #[test]
    fn formatea_proxima_en_su_zona() {
        assert_eq!(
            formatear_proxima(Some("2026-12-05T15:00:00.000Z"), "America/Mexico_City").as_deref(),
            Some("05/12/2026 09:00")
        );
        assert_eq!(formatear_proxima(None, "UTC"), None);
    }
}
