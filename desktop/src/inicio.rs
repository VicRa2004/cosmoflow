//! Pendientes (portada), como `/dashboard` en la web: pestañas «Por hacer», «Por revisar»,
//! «Esperando revisión» y «Todas», cada una con su lista y el detalle de la tarea seleccionada al lado.

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    alert::Alert,
    button::{Button, ButtonVariants as _},
    calendar::Date,
    date_picker::{DatePicker, DatePickerEvent, DatePickerState},
    notification::Notification,
    spinner::Spinner,
    tab::TabBar,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde_json::json;

use crate::calendario::{
    FechaCivil, UrgenciaVencimiento, detalle_tarea_solo_lectura, etiqueta_vencimiento,
};
use crate::eventos::{Recurso, al_cambiar};
use crate::filtros_tareas::{
    Cambio, Catalogo, FiltrosPendientes, Vencimiento, selectores_pendientes,
};
use crate::modelos::{EstadoTarea, Pagina, Prioridad, Tarea};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Pestana {
    PorHacer,
    PorRevisar,
    Esperando,
    /// Todo lo abierto que ve: también lo de sus organizaciones, equipos y proyectos.
    Todas,
}

impl Pestana {
    const ORDEN: [Self; 4] = [
        Self::PorHacer,
        Self::PorRevisar,
        Self::Esperando,
        Self::Todas,
    ];

    fn etiqueta(self) -> &'static str {
        match self {
            Self::PorHacer => "Por hacer",
            Self::PorRevisar => "Por revisar",
            Self::Esperando => "Esperando revisión",
            Self::Todas => "Todas",
        }
    }

    /// Las mismas consultas que `useTareasQuery` de la web.
    fn ruta(self) -> &'static str {
        match self {
            Self::PorHacer => "/tareas/pendientes?limite=100&sinRevision=true",
            Self::PorRevisar => "/tareas?porRevisar=true&limite=100",
            Self::Esperando => "/tareas?asignadas=true&estado=en_revision&limite=100",
            Self::Todas => "/tareas/pendientes?limite=100&sinRevision=true&todas=true",
        }
    }

    /// Solo «Por hacer» y «Todas» se filtran, como en la web.
    fn filtrable(self) -> bool {
        matches!(self, Self::PorHacer | Self::Todas)
    }

    fn vacio(self) -> (&'static str, &'static str) {
        match self {
            Self::PorHacer => (
                "Nada pendiente",
                "Crea una tarea y aparecerá aquí, ordenada por vencimiento.",
            ),
            Self::PorRevisar => (
                "Nada por revisar",
                "Cuando te entreguen una tarea que revisas tú, aparecerá aquí.",
            ),
            Self::Esperando => (
                "Nada esperando revisión",
                "Las tareas de equipo o proyecto que entregues aparecerán aquí hasta que las revisen.",
            ),
            Self::Todas => (
                "Nada abierto",
                "Aquí aparecen las tareas abiertas de tus organizaciones, equipos y proyectos.",
            ),
        }
    }
}

/// Lo que ofrece el botón de cada tarea (igual que `BotonCompletar` de la web).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Accion {
    Completar,
    /// En equipo o proyecto, completar sin ser revisor la manda a revisión.
    Entregar,
    Reabrir,
    /// Soy su revisor: aprobar o devolver.
    Revisar,
    /// Entregada; espera a otro revisor.
    EnRevision,
    Ninguna,
}

fn accion_tarea(t: &Tarea, yo: Option<i64>) -> Accion {
    let soy_revisor = yo.is_some_and(|yo| t.revisor_ids.contains(&yo));
    match t.estado {
        EstadoTarea::Cancelada => Accion::Ninguna,
        EstadoTarea::EnRevision if soy_revisor => Accion::Revisar,
        EstadoTarea::EnRevision => Accion::EnRevision,
        EstadoTarea::Completada => Accion::Reabrir,
        _ if t.tiene_revision() && !soy_revisor => Accion::Entregar,
        _ => Accion::Completar,
    }
}

#[derive(Debug)]
struct GruposVencimiento<'a> {
    atrasadas: Vec<&'a Tarea>,
    hoy: Vec<&'a Tarea>,
    proximas: Vec<&'a Tarea>,
    sin_fecha: Vec<&'a Tarea>,
}

fn clasificar_pendientes<'a>(tareas: &'a [Tarea], hoy: FechaCivil) -> GruposVencimiento<'a> {
    let mut grupos = GruposVencimiento {
        atrasadas: vec![],
        hoy: vec![],
        proximas: vec![],
        sin_fecha: vec![],
    };
    for t in tareas {
        match t.fecha_vencimiento.as_deref().and_then(FechaCivil::parsear) {
            Some(vence) if vence < hoy => grupos.atrasadas.push(t),
            Some(vence) if vence == hoy => grupos.hoy.push(t),
            Some(_) => grupos.proximas.push(t),
            None => grupos.sin_fecha.push(t),
        }
    }
    grupos
}

pub struct InicioView {
    pestana: Pestana,
    /// Una lista por pestaña (orden de `Pestana::ORDEN`) y su total en el backend.
    listas: [Vec<Tarea>; 4],
    totales: [i64; 4],
    filtros: FiltrosPendientes,
    /// La lista de la pestaña actual con los filtros puestos, y su total.
    filtrada: (Vec<Tarea>, i64),
    catalogo: Catalogo,
    desde: Entity<DatePickerState>,
    hasta: Entity<DatePickerState>,
    seleccion: Option<i64>,
    /// La seleccionada que salió de la lista al refrescar, mientras tenga un comentario a medias.
    retenida: Option<Tarea>,
    yo: Option<i64>,
    cargando: bool,
    error: Option<SharedString>,
    revision: u64,
    conversacion: Option<Entity<crate::conversacion_tarea::ConversacionTarea>>,
    adjuntos: Option<Entity<crate::adjuntos::Adjuntos>>,
    _cambios: Subscription,
    _fechas: [Subscription; 2],
}

impl InicioView {
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let desde = cx.new(|cx| DatePickerState::new(window, cx));
        let hasta = cx.new(|cx| DatePickerState::new(window, cx));
        let _fechas = [&desde, &hasta].map(|fecha| {
            cx.subscribe_in(fecha, window, |this, _, _: &DatePickerEvent, window, cx| {
                this.cambiar_rango(window, cx)
            })
        });
        let mut vista = Self {
            pestana: Pestana::PorHacer,
            listas: Default::default(),
            totales: [0; 4],
            filtros: FiltrosPendientes::default(),
            filtrada: Default::default(),
            catalogo: Catalogo::default(),
            desde,
            hasta,
            _fechas,
            seleccion: None,
            retenida: None,
            yo: None,
            cargando: false,
            error: None,
            revision: 0,
            conversacion: None,
            adjuntos: None,
            _cambios: al_cambiar(Recurso::Tareas, window, cx, Self::refrescar),
        };
        vista.cargar(window, cx);
        vista.cargar_catalogo(cx);
        vista
    }

    /// Organizaciones, equipos, proyectos y tags que ofrecen los filtros.
    fn cargar_catalogo(&mut self, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        cx.spawn(async move |this, cx| {
            let catalogo = cx
                .background_spawn(async move { Catalogo::cargar(&api) })
                .await;
            this.update(cx, |this, cx| {
                this.catalogo = catalogo;
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn filtrando(&self) -> bool {
        self.pestana.filtrable() && self.filtros.activos() > 0
    }

    fn recargar_filtrada(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.filtrada = Default::default();
        self.seleccion = None;
        self.cargar(window, cx);
    }

    fn filtrar(&mut self, cambio: Cambio, window: &mut Window, cx: &mut Context<Self>) {
        self.filtros.aplicar(cambio);
        if self.filtros.vencimiento != Some(Vencimiento::Rango) {
            self.vaciar_fechas(window, cx);
        }
        self.recargar_filtrada(window, cx);
    }

    fn cambiar_rango(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let leer = |fecha: &Entity<DatePickerState>| {
            let dia = fecha.read(cx).date().start()?;
            FechaCivil::parsear(&dia.to_string())
        };
        (self.filtros.desde, self.filtros.hasta) = (leer(&self.desde), leer(&self.hasta));
        self.recargar_filtrada(window, cx);
    }

    fn vaciar_fechas(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        for fecha in [&self.desde, &self.hasta] {
            fecha.update(cx, |f, cx| f.set_date(Date::Single(None), window, cx));
        }
    }

    fn limpiar_filtros(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.filtros = FiltrosPendientes::default();
        self.vaciar_fechas(window, cx);
        self.recargar_filtrada(window, cx);
    }

    fn indice(&self) -> usize {
        Pestana::ORDEN
            .iter()
            .position(|p| *p == self.pestana)
            .unwrap_or(0)
    }

    fn lista(&self) -> &[Tarea] {
        if self.filtrando() {
            &self.filtrada.0
        } else {
            &self.listas[self.indice()]
        }
    }

    fn seleccionar_primera_si_falta(&mut self) {
        if !self.lista().iter().any(|t| Some(t.id) == self.seleccion) {
            self.seleccion = self.lista().first().map(|t| t.id);
        }
    }

    /// La tarea del panel de detalle.
    fn abierta(&self) -> Option<Tarea> {
        let id = self.seleccion?;
        self.lista()
            .iter()
            .chain(&self.retenida)
            .find(|t| t.id == id)
            .cloned()
    }

    /// Carga todas las pestañas: una acción en una cambia los contadores de las otras.
    pub fn cargar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.pedir(false, window, cx);
    }

    /// Recarga por un cambio en el servidor: sin spinner ni mover lo que se está viendo.
    fn refrescar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        // Con una carga en curso, esta la sustituye y debe comportarse como ella.
        self.pedir(!self.cargando, window, cx);
    }

    fn pedir(&mut self, silenciosa: bool, window: &mut Window, cx: &mut Context<Self>) {
        self.revision += 1;
        let revision = self.revision;
        if !silenciosa {
            self.cargando = true;
            self.error = None;
        }
        self.yo = crate::api(cx).usuario().map(|u| u.id);
        cx.notify();

        let api = crate::api(cx);
        let ruta_filtrada = self.filtrando().then(|| {
            format!(
                "{}{}",
                self.pestana.ruta(),
                self.filtros.parametros(FechaCivil::hoy_local())
            )
        });
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    let mut paginas = Vec::with_capacity(Pestana::ORDEN.len());
                    for p in Pestana::ORDEN {
                        paginas.push(api.get::<Pagina<Tarea>>(p.ruta())?);
                    }
                    let filtrada = match ruta_filtrada {
                        Some(ruta) => Some(api.get::<Pagina<Tarea>>(&ruta)?),
                        None => None,
                    };
                    Ok::<_, crate::api::ErrorApi>((paginas, filtrada))
                })
                .await;
            this.update(cx, |this, cx| {
                if this.revision != revision {
                    return;
                }
                this.cargando = false;
                match r {
                    Ok((paginas, filtrada)) => {
                        let abierta = silenciosa.then(|| this.abierta()).flatten();
                        this.error = None;
                        for (i, p) in paginas.into_iter().enumerate() {
                            this.totales[i] = p.total_elementos;
                            this.listas[i] = p.datos;
                        }
                        if let Some(p) = filtrada {
                            this.filtrada = (p.datos, p.total_elementos);
                        }
                        this.retenida = abierta.filter(|t| {
                            !this.lista().iter().any(|x| x.id == t.id)
                                && this
                                    .conversacion
                                    .as_ref()
                                    .is_some_and(|c| c.read(cx).tiene_borrador(cx))
                        });
                        if this.retenida.is_none() {
                            this.seleccionar_primera_si_falta();
                        }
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

    fn cambiar_estado(
        &mut self,
        id: i64,
        estado: EstadoTarea,
        exito: &'static str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    api.put::<Tarea>(&format!("/tareas/{id}"), json!({ "estado": estado.api() }))
                })
                .await;
            this.update_in(cx, |this, window, cx| match r {
                Ok(_) => {
                    window.push_notification(Notification::success(exito), cx);
                    this.cargar(window, cx);
                }
                Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
            })
            .ok();
        })
        .detach();
    }

    /// Mismo editor completo que en Tareas; al guardar se recargan las pestañas.
    fn abrir_nueva_tarea(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let vista = cx.entity().downgrade();
        crate::editor_tarea::abrir(
            None,
            crate::editor_tarea::Ambito::default(),
            EstadoTarea::Pendiente,
            move |_, window, cx| {
                vista.update(cx, |v, cx| v.cargar(window, cx)).ok();
            },
            window,
            cx,
        );
    }

    /// Botones de acción de una tarea; `clave` distingue los de la fila y los del detalle.
    fn botones_accion(&self, t: &Tarea, clave: &'static str, cx: &mut Context<Self>) -> Div {
        let id = t.id;
        let boton = |nombre: &'static str, icono: IconName, etiqueta: &'static str| {
            Button::new(SharedString::from(format!("{clave}-{nombre}-{id}")))
                .outline()
                .small()
                .icon(icono)
                .label(etiqueta)
        };
        let accion = accion_tarea(t, self.yo);
        h_flex().gap_2().flex_shrink_0().map(|d| match accion {
            Accion::Completar | Accion::Entregar => {
                let entrega = accion == Accion::Entregar;
                d.child(
                    boton(
                        "completar",
                        if entrega {
                            IconName::Send
                        } else {
                            IconName::CircleCheck
                        },
                        if entrega { "Entregar" } else { "Completar" },
                    )
                    // Hasta resolver sus dependencias (el backend también lo exige).
                    .disabled(t.bloqueada)
                    .when(t.bloqueada, |b| b.tooltip("Bloqueada por otras tareas"))
                    .when(entrega && !t.bloqueada, |b| b.tooltip("Enviar a revisión"))
                    .on_click(cx.listener(move |this, _, window, cx| {
                        let exito = if entrega {
                            "Tarea entregada a revisión."
                        } else {
                            "Tarea completada."
                        };
                        this.cambiar_estado(id, EstadoTarea::Completada, exito, window, cx)
                    })),
                )
            }
            Accion::Reabrir => d.child(boton("reabrir", IconName::RotateCcw, "Reabrir").on_click(
                cx.listener(move |this, _, window, cx| {
                    this.cambiar_estado(id, EstadoTarea::Pendiente, "Tarea reabierta.", window, cx)
                }),
            )),
            Accion::Revisar => d
                .child(
                    boton("devolver", IconName::Undo2, "Devolver").on_click(cx.listener(
                        move |this, _, window, cx| {
                            this.cambiar_estado(
                                id,
                                EstadoTarea::EnProgreso,
                                "Tarea devuelta.",
                                window,
                                cx,
                            )
                        },
                    )),
                )
                .child(
                    boton("aprobar", IconName::CircleCheck, "Aprobar").on_click(cx.listener(
                        move |this, _, window, cx| {
                            this.cambiar_estado(
                                id,
                                EstadoTarea::Completada,
                                "Tarea aprobada.",
                                window,
                                cx,
                            )
                        },
                    )),
                ),
            Accion::EnRevision => d.child(
                Button::new(("en-revision", id as u64))
                    .outline()
                    .small()
                    .label("En revisión")
                    .disabled(true),
            ),
            Accion::Ninguna => d,
        })
    }

    fn render_cabecera(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let saludo = crate::api(cx)
            .usuario()
            .map(|u| format!("Hola, {}.", u.nombre))
            .unwrap_or_default();
        let indice = self.indice();
        let etiquetas: Vec<String> = Pestana::ORDEN
            .iter()
            .zip(self.totales)
            .map(|(p, total)| match total {
                0 => p.etiqueta().to_string(),
                n => format!("{} ({n})", p.etiqueta()),
            })
            .collect();

        v_flex()
            .px_6()
            .pt_5()
            .gap_3()
            .border_b_1()
            .border_color(cx.theme().border)
            .child(
                h_flex()
                    .justify_between()
                    .items_center()
                    .gap_3()
                    .child(
                        v_flex()
                            .gap_0p5()
                            .child(div().text_2xl().font_semibold().child("Pendientes"))
                            .child(
                                div()
                                    .text_sm()
                                    .text_color(cx.theme().muted_foreground)
                                    .child(saludo),
                            ),
                    )
                    .child(
                        h_flex()
                            .gap_2()
                            .child(
                                Button::new("inicio-recargar")
                                    .ghost()
                                    .small()
                                    .icon(IconName::RefreshCw)
                                    .tooltip("Recargar")
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        this.cargar(window, cx);
                                        this.cargar_catalogo(cx);
                                    })),
                            )
                            .child(
                                Button::new("inicio-nueva")
                                    .primary()
                                    .small()
                                    .icon(IconName::Plus)
                                    .label("Nueva tarea")
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        this.abrir_nueva_tarea(window, cx)
                                    })),
                            ),
                    ),
            )
            .child(
                TabBar::new("pestanas-pendientes")
                    .underline()
                    .small()
                    .selected_index(indice)
                    .children(etiquetas)
                    .on_click(cx.listener(|this, i: &usize, window, cx| {
                        if let Some(&p) = Pestana::ORDEN.get(*i) {
                            this.pestana = p;
                            this.seleccion = None;
                            // Cada pestaña empieza sin filtros, como en la web.
                            if this.filtros.activos() > 0 || this.filtros.vencimiento.is_some() {
                                this.filtros = FiltrosPendientes::default();
                                this.filtrada = Default::default();
                                this.vaciar_fechas(window, cx);
                            }
                            this.seleccionar_primera_si_falta();
                            cx.notify();
                        }
                    })),
            )
    }

    fn barra_filtros(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let activos = self.filtros.activos();
        let total = if activos == 0 {
            self.totales[self.indice()]
        } else {
            self.filtrada.1
        };
        h_flex()
            .flex_wrap()
            .items_center()
            .gap_2()
            .px_6()
            .py_2()
            .border_b_1()
            .border_color(cx.theme().border)
            .children(selectores_pendientes(
                &self.filtros,
                &self.catalogo,
                Self::filtrar,
                cx,
            ))
            .when(self.filtros.vencimiento == Some(Vencimiento::Rango), |d| {
                d.child(
                    div().w(px(170.)).child(
                        DatePicker::new(&self.desde)
                            .small()
                            .cleanable(true)
                            .placeholder("Vence desde"),
                    ),
                )
                .child(
                    div().w(px(170.)).child(
                        DatePicker::new(&self.hasta)
                            .small()
                            .cleanable(true)
                            .placeholder("Vence hasta"),
                    ),
                )
            })
            .when(activos > 0, |d| {
                d.child(
                    Button::new("limpiar-filtros")
                        .ghost()
                        .small()
                        .icon(IconName::X)
                        .label(format!("Limpiar ({activos})"))
                        .on_click(
                            cx.listener(|this, _, window, cx| this.limpiar_filtros(window, cx)),
                        ),
                )
            })
            .child(div().flex_1())
            .child(
                div()
                    .text_xs()
                    .text_color(cx.theme().muted_foreground)
                    .child(match total {
                        1 => "1 pendiente".to_string(),
                        n => format!("{n} pendientes"),
                    }),
            )
    }

    fn fila_tarea(&self, t: &Tarea, hoy: FechaCivil, cx: &mut Context<Self>) -> impl IntoElement {
        let id = t.id;
        let seleccionada = self.seleccion == Some(id);
        let (vence_txt, urgencia) =
            etiqueta_vencimiento(t.fecha_vencimiento.as_deref(), t.estado.is_abierta(), hoy);
        let color_vence = match urgencia {
            UrgenciaVencimiento::Vencida => cx.theme().danger,
            UrgenciaVencimiento::HoyOManana => cx.theme().warning,
            UrgenciaVencimiento::Normal => cx.theme().muted_foreground,
        };
        let compartida =
            t.organizacion_id.is_some() || t.proyecto_id.is_some() || t.equipo_id.is_some();

        h_flex()
            .id(("inicio-tarea", id as u64))
            .gap_3()
            .px_3()
            .py_2()
            .rounded(cx.theme().radius)
            .when(seleccionada, |d| d.bg(cx.theme().accent))
            .hover(|d| d.bg(cx.theme().accent.opacity(0.6)))
            .on_click(cx.listener(move |this, _, _, cx| {
                this.seleccion = Some(id);
                cx.notify();
            }))
            .child(
                v_flex()
                    .flex_1()
                    .min_w_0()
                    .gap_0p5()
                    .child(
                        div()
                            .text_sm()
                            .font_medium()
                            .truncate()
                            .child(t.titulo.clone()),
                    )
                    .child(
                        h_flex()
                            .gap_2()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .child(if compartida { "Compartida" } else { "Personal" })
                            .child("·")
                            .child(div().text_color(color_vence).child(vence_txt))
                            .when(t.prioridad == Prioridad::Alta, |d| {
                                d.child(div().text_color(cx.theme().danger).child("· Alta"))
                            })
                            .when(t.estado != EstadoTarea::Pendiente, |d| {
                                d.child(format!("· {}", t.estado.etiqueta()))
                            })
                            .when(t.bloqueada, |d| d.child("· Bloqueada")),
                    ),
            )
            .child(self.botones_accion(t, "fila", cx))
    }

    fn grupo(
        &self,
        id: &'static str,
        titulo: &'static str,
        tareas: &[&Tarea],
        hoy: FechaCivil,
        acento: Option<Hsla>,
        cx: &mut Context<Self>,
    ) -> Option<AnyElement> {
        if tareas.is_empty() {
            return None;
        }
        let filas: Vec<AnyElement> = tareas
            .iter()
            .map(|t| self.fila_tarea(t, hoy, cx).into_any_element())
            .collect();
        Some(
            v_flex()
                .id(id)
                .gap_1()
                .child(
                    h_flex()
                        .px_3()
                        .pt_2()
                        .pb_1()
                        .justify_between()
                        .text_xs()
                        .child(
                            div()
                                .font_semibold()
                                .when_some(acento, |d, c| d.text_color(c))
                                .child(titulo),
                        )
                        .child(
                            div()
                                .text_color(cx.theme().muted_foreground)
                                .child(tareas.len().to_string()),
                        ),
                )
                .children(filas)
                .into_any_element(),
        )
    }

    fn render_lista(&self, hoy: FechaCivil, cx: &mut Context<Self>) -> impl IntoElement {
        // «Por hacer» y «Todas» van agrupadas por vencimiento; las de revisión, tal cual llegan.
        let filas: Vec<AnyElement> = if matches!(self.pestana, Pestana::PorHacer | Pestana::Todas) {
            let g = clasificar_pendientes(self.lista(), hoy);
            [
                self.grupo(
                    "sec-atrasadas",
                    "ATRASADAS",
                    &g.atrasadas,
                    hoy,
                    Some(cx.theme().danger),
                    cx,
                ),
                self.grupo("sec-hoy", "HOY", &g.hoy, hoy, Some(cx.theme().warning), cx),
                self.grupo("sec-proximas", "PRÓXIMAS", &g.proximas, hoy, None, cx),
                self.grupo("sec-sin-fecha", "SIN FECHA", &g.sin_fecha, hoy, None, cx),
            ]
            .into_iter()
            .flatten()
            .collect()
        } else {
            self.lista()
                .iter()
                .map(|t| self.fila_tarea(t, hoy, cx).into_any_element())
                .collect()
        };
        let (titulo_vacio, texto_vacio) = self.pestana.vacio();

        v_flex()
            .id("inicio-lista")
            .size_full()
            .overflow_y_scroll()
            .p_3()
            .gap_2()
            .map(|d| match (&self.error, self.cargando, filas.is_empty()) {
                (Some(e), _, _) => d.child(
                    v_flex()
                        .p_3()
                        .gap_3()
                        .child(Alert::error("inicio-error", e.clone()))
                        .child(
                            Button::new("inicio-reintentar")
                                .small()
                                .outline()
                                .label("Reintentar")
                                .on_click(
                                    cx.listener(|this, _, window, cx| this.cargar(window, cx)),
                                ),
                        ),
                ),
                (None, true, true) => {
                    d.child(div().p_8().flex().justify_center().child(Spinner::new()))
                }
                (None, false, true) if self.filtrando() => {
                    d.child(
                        v_flex()
                            .p_8()
                            .gap_2()
                            .items_center()
                            .text_center()
                            .text_color(cx.theme().muted_foreground)
                            .child(Icon::new(IconName::SearchX).size_6())
                            .child(
                                div()
                                    .text_sm()
                                    .font_medium()
                                    .child("No hay pendientes con estos filtros"),
                            )
                            .child(div().text_xs().child(
                                "Prueba a ajustar o limpiar los filtros para ver más tareas.",
                            ))
                            .child(
                                Button::new("vacio-limpiar")
                                    .small()
                                    .outline()
                                    .label("Limpiar filtros")
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        this.limpiar_filtros(window, cx)
                                    })),
                            ),
                    )
                }
                (None, false, true) => d.child(
                    v_flex()
                        .p_8()
                        .gap_2()
                        .items_center()
                        .text_center()
                        .text_color(cx.theme().muted_foreground)
                        .child(Icon::new(IconName::CircleCheck).size_6())
                        .child(div().text_sm().font_medium().child(titulo_vacio))
                        .child(div().text_xs().child(texto_vacio)),
                ),
                _ => d.children(filas),
            })
    }

    fn render_detalle(
        &mut self,
        hoy: FechaCivil,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        let seleccionada = self.abierta();

        v_flex().size_full().child(match seleccionada {
            Some(t) => v_flex()
                .id("inicio-detalle")
                .size_full()
                .overflow_y_scroll()
                .p_5()
                .gap_4()
                .child(
                    v_flex()
                        .gap_2()
                        .child(div().text_lg().font_semibold().child(t.titulo.clone()))
                        .child(self.botones_accion(&t, "detalle", cx).when(
                            // Solo las personales se mueven (RN-45).
                            t.organizacion_id.is_none() && t.id > 0,
                            |d| {
                                let id = t.id;
                                d.child(
                                    Button::new(("mover-tarea", id as u64))
                                        .outline()
                                        .small()
                                        .icon(IconName::FolderInput)
                                        .label("Mover")
                                        .on_click(cx.listener(move |_, _, window, cx| {
                                            let vista = cx.entity().downgrade();
                                            crate::mover_tarea::abrir(
                                                id,
                                                move |window, cx| {
                                                    vista
                                                        .update(cx, |v, cx| {
                                                            v.conversacion = None;
                                                            v.cargar(window, cx)
                                                        })
                                                        .ok();
                                                },
                                                window,
                                                cx,
                                            )
                                        })),
                                )
                            },
                        )),
                )
                .child(detalle_tarea_solo_lectura(&t, hoy, cx))
                .child(crate::adjuntos::Adjuntos::para(
                    &mut self.adjuntos,
                    crate::adjuntos::Destino::Tarea(t.id),
                    true,
                    window,
                    cx,
                ))
                .child(crate::conversacion_tarea::ConversacionTarea::para(
                    &mut self.conversacion,
                    &t,
                    window,
                    cx,
                ))
                .into_any_element(),
            None => v_flex()
                .size_full()
                .items_center()
                .justify_center()
                .p_6()
                .gap_2()
                .text_center()
                .text_color(cx.theme().muted_foreground)
                .child(Icon::new(IconName::SquareCheck).size_6())
                .child(
                    div()
                        .text_sm()
                        .child("Selecciona una tarea para ver su detalle"),
                )
                .into_any_element(),
        })
    }
}

impl Render for InicioView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let hoy = FechaCivil::hoy_utc();
        v_flex()
            .size_full()
            .child(self.render_cabecera(cx))
            .when(self.pestana.filtrable(), |d| {
                d.child(self.barra_filtros(cx))
            })
            .child(
                div().flex_1().min_h_0().child(
                    h_resizable("inicio-paneles")
                        .on_resize(crate::preferencias::guardar_ancho_panel(
                            "inicio-paneles",
                            1,
                        ))
                        .child(resizable_panel().child(self.render_lista(hoy, cx)))
                        .child(
                            resizable_panel()
                                .size(crate::preferencias::ancho_panel("inicio-paneles", 360., cx))
                                .size_range(px(260.)..px(720.))
                                .child(self.render_detalle(hoy, window, cx)),
                        ),
                ),
            )
    }
}

#[cfg(test)]
mod tests {
    use super::{Accion, accion_tarea, clasificar_pendientes};
    use crate::calendario::FechaCivil;
    use crate::modelos::{EstadoTarea, Prioridad, Subtarea, Tarea};

    fn tarea(
        id: i64,
        estado: EstadoTarea,
        prioridad: Prioridad,
        vencimiento: Option<&str>,
    ) -> Tarea {
        Tarea {
            id,
            titulo: format!("Tarea {id}"),
            contenido: String::new(),
            estado,
            prioridad,
            fecha_inicio: None,
            fecha_vencimiento: vencimiento.map(str::to_string),
            color: None,
            tag_ids: vec![],
            responsable_ids: vec![],
            organizacion_id: None,
            equipo_id: None,
            proyecto_id: None,
            subtareas: Vec::<Subtarea>::new(),
            bloqueada: false,
            revisor_ids: vec![],
            dependencias: vec![],
        }
    }

    #[test]
    fn clasifica_pendientes_por_vencimiento() {
        let hoy = FechaCivil {
            anio: 2026,
            mes: 11,
            dia: 24,
        };
        let tareas = vec![
            tarea(
                1,
                EstadoTarea::Pendiente,
                Prioridad::Alta,
                Some("2026-11-22"),
            ),
            tarea(
                2,
                EstadoTarea::EnProgreso,
                Prioridad::Media,
                Some("2026-11-24"),
            ),
            tarea(
                3,
                EstadoTarea::Pendiente,
                Prioridad::Baja,
                Some("2026-11-26"),
            ),
            tarea(4, EstadoTarea::Pendiente, Prioridad::Alta, None),
        ];
        let g = clasificar_pendientes(&tareas, hoy);
        let ids = |v: &[&Tarea]| v.iter().map(|t| t.id).collect::<Vec<_>>();
        assert_eq!(ids(&g.atrasadas), vec![1]);
        assert_eq!(ids(&g.hoy), vec![2]);
        assert_eq!(ids(&g.proximas), vec![3]);
        assert_eq!(ids(&g.sin_fecha), vec![4]);
    }

    #[test]
    fn elige_la_accion_como_la_web() {
        let yo = Some(7);
        let mut t = tarea(1, EstadoTarea::Pendiente, Prioridad::Media, None);
        assert_eq!(accion_tarea(&t, yo), Accion::Completar, "personal");

        t.equipo_id = Some(3);
        assert_eq!(
            accion_tarea(&t, yo),
            Accion::Entregar,
            "de equipo, no soy revisor"
        );
        t.revisor_ids = vec![7];
        assert_eq!(
            accion_tarea(&t, yo),
            Accion::Completar,
            "de equipo, soy revisor"
        );

        t.estado = EstadoTarea::EnRevision;
        assert_eq!(accion_tarea(&t, yo), Accion::Revisar);
        t.revisor_ids = vec![8];
        assert_eq!(accion_tarea(&t, yo), Accion::EnRevision);

        t.estado = EstadoTarea::Completada;
        assert_eq!(accion_tarea(&t, yo), Accion::Reabrir);
        t.estado = EstadoTarea::Cancelada;
        assert_eq!(accion_tarea(&t, yo), Accion::Ninguna);
    }
}
