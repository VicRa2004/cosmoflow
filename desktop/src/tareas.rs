//! Tareas: lista filtrada por estado (maestro) y detalle de la seleccionada, o tablero por
//! estado. Con «Seleccionar» (o Ctrl/Cmd+clic) se eligen varias para cambiar estado,
//! prioridad o eliminarlas en lote.

pub(crate) mod duplicar;

use std::rc::Rc;

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    alert::Alert,
    button::{Button, ButtonVariants as _},
    checkbox::Checkbox,
    input::{Input, InputEvent, InputState},
    menu::{DropdownMenu as _, PopupMenuItem},
    notification::Notification,
    spinner::Spinner,
    text::TextView,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde_json::json;

use crate::adjuntos::{self, Adjuntos};
use crate::api::ErrorApi;
use crate::arrastre_tareas::{
    EnVuelo, TareaArrastrada, VistaArrastrable, motivo_no_mover, mover_estado,
};
use crate::conversacion_tarea::ConversacionTarea;
use crate::editor_tarea::{self, Ambito, color_hex};
use crate::eventos::{Recurso, al_cambiar};
use crate::filtros_tareas::{Catalogo, Destino, Opcion, selector};
use crate::modelos::{
    Equipo, EstadoTarea, MiembroOrganizacion, Pagina, Prioridad, Proyecto, Tag, Tarea,
};

/// `None` = todos los estados.
const FILTROS: [Option<EstadoTarea>; 6] = [
    None,
    Some(EstadoTarea::Pendiente),
    Some(EstadoTarea::EnProgreso),
    Some(EstadoTarea::EnRevision),
    Some(EstadoTarea::Completada),
    Some(EstadoTarea::Cancelada),
];

/// Qué tareas se ven, como `SelectorContextoTareas` de la web.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
enum Contexto {
    #[default]
    Personales,
    Asignadas,
    AsignadasPorMi,
    PorRevisar,
    Destino(Destino),
}

/// `orden` de `GET /tareas`; vacío es el de por defecto (vencimiento más próximo).
const ORDENES: [(&str, &str); 4] = [
    ("", "Vencimiento más próximo"),
    ("vencimiento_desc", "Vencimiento más lejano"),
    ("recientes", "Más recientes"),
    ("antiguas", "Más antiguas"),
];

#[derive(Clone, Default)]
struct Filtros {
    contexto: Contexto,
    estado: Option<EstadoTarea>,
    tag_id: Option<i64>,
    responsable_id: Option<i64>,
    fijadas: bool,
    orden: &'static str,
}

/// El editor de una tarea existente usa los miembros y tags de su organización.
fn ambito_de(t: &Tarea) -> Ambito {
    Ambito {
        organizacion_id: t.organizacion_id,
        proyecto_id: t.proyecto_id,
        equipo_id: t.equipo_id,
    }
}

/// Quienes ven las tareas del destino (RN-23), como `useMiembrosDestino` de la web. Bloqueante.
fn responsables_de(api: &crate::api::Api, destino: Destino) -> Vec<(i64, String)> {
    let org = destino.organizacion();
    let miembros = api
        .get::<Vec<MiembroOrganizacion>>(&format!("/organizaciones/{org}/miembros"))
        .unwrap_or_default();
    let posibles: Option<Vec<i64>> = match destino {
        Destino::Organizacion(_) => None,
        Destino::Equipo { id, .. } | Destino::Proyecto { id, .. } => {
            let equipos = api
                .get::<Vec<Equipo>>(&format!("/organizaciones/{org}/equipos"))
                .unwrap_or_default();
            let proyecto = matches!(destino, Destino::Proyecto { .. })
                .then(|| {
                    api.get::<Vec<Proyecto>>(&format!("/organizaciones/{org}/proyectos"))
                        .unwrap_or_default()
                        .into_iter()
                        .find(|p| p.id == id)
                })
                .flatten();
            let equipo_ids = proyecto.as_ref().map_or(vec![id], |p| p.equipo_ids.clone());
            Some(
                equipos
                    .iter()
                    .filter(|e| equipo_ids.contains(&e.id))
                    .flat_map(|e| e.miembros.iter().map(|m| m.usuario_id))
                    .chain(proyecto.into_iter().flat_map(|p| p.integrante_ids))
                    .collect(),
            )
        }
    };
    miembros
        .into_iter()
        .filter(|m| posibles.as_ref().is_none_or(|p| p.contains(&m.usuario_id)))
        .map(|m| (m.usuario_id, m.nombre))
        .collect()
}

pub struct TareasView {
    filtros: Filtros,
    catalogo: Catalogo,
    /// Responsables por los que filtrar en una organización, equipo o proyecto.
    responsables: Vec<(i64, String)>,
    /// Para mostrar el nombre de los tags en el detalle.
    tags: Vec<Tag>,
    busqueda: Entity<InputState>,
    /// La búsqueda aplicada (Enter); un refresco no toma lo que se está escribiendo.
    ultima_busqueda: String,
    tareas: Vec<Tarea>,
    total: i64,
    seleccion: Option<i64>,
    /// La seleccionada que salió de la lista al refrescar y sigue existiendo, o la copia recién
    /// duplicada que el filtro no incluye.
    retenida: Option<Tarea>,
    duplicando: bool,
    puede_duplicar: bool,
    /// `tareas:actualizar`: sin él no se arrastra ni se mueve.
    puede_mover: bool,
    permisos_cargados: bool,
    en_vuelo: EnVuelo,
    cargando: bool,
    error: Option<SharedString>,
    /// Descarta respuestas de una carga anterior si el filtro cambió entretanto.
    revision: u64,
    conversacion: Option<Entity<ConversacionTarea>>,
    adjuntos: Option<Entity<Adjuntos>>,
    /// Tablero por estado en lugar de lista + detalle.
    tablero: bool,
    /// Modo selección múltiple: el clic marca en vez de abrir.
    seleccionando: bool,
    seleccionadas: Vec<i64>,
    aplicando_lote: bool,
    _suscripciones: Vec<Subscription>,
}

/// `GET /tareas` de la vista. El tablero trae todos los estados (las columnas los separan) y,
/// como en la web, ignora el orden.
fn ruta_listado(filtros: &Filtros, tablero: bool, busqueda: &str) -> String {
    // shortcut: solo la primera página de 100 (también el máximo de un lote); paginar si alguien tiene más.
    let mut ruta = "/tareas?limite=100".to_string();
    // «Por revisar» ya son solo las «En revisión».
    let con_estado = !tablero && filtros.contexto != Contexto::PorRevisar;
    if let Some(estado) = filtros.estado.filter(|_| con_estado) {
        ruta.push_str(&format!("&estado={}", estado.api()));
    }
    match filtros.contexto {
        Contexto::Personales => {}
        Contexto::Asignadas => ruta.push_str("&asignadas=true"),
        Contexto::AsignadasPorMi => ruta.push_str("&asignadasPorMi=true"),
        Contexto::PorRevisar => ruta.push_str("&porRevisar=true"),
        Contexto::Destino(d) => ruta.push_str(&format!("&{}", d.parametro())),
    }
    if let Some(tag) = filtros.tag_id {
        ruta.push_str(&format!("&tagId={tag}"));
    }
    if let Some(responsable) = filtros.responsable_id {
        ruta.push_str(&format!("&responsableId={responsable}"));
    }
    if filtros.fijadas {
        ruta.push_str("&fijada=true");
    }
    if !tablero && !filtros.orden.is_empty() {
        ruta.push_str(&format!("&orden={}", filtros.orden));
    }
    if !busqueda.is_empty() {
        ruta.push_str(&format!("&busqueda={}", crate::api::codificar(busqueda)));
    }
    ruta
}

/// Columnas del tablero: «En revisión» solo si alguna tarea puede pasar por ella (como la web).
fn columnas(tareas: &[Tarea]) -> Vec<EstadoTarea> {
    let con_revision = tareas.iter().any(Tarea::tiene_revision);
    EstadoTarea::TODOS
        .into_iter()
        .filter(|e| con_revision || *e != EstadoTarea::EnRevision)
        .collect()
}

/// Acción de mover la tarea `id` a otro estado (menú de la tarjeta o soltar en una columna).
pub(crate) type MoverTarea = Rc<dyn Fn(i64, EstadoTarea, &mut Window, &mut App)>;

/// Tarjeta del tablero; con `mover` se arrastra a otra columna o se mueve desde su menú.
pub(crate) fn tarjeta(
    t: &Tarea,
    marcada: bool,
    al_pulsar: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
    mover: Option<MoverTarea>,
    cx: &App,
) -> AnyElement {
    let id = t.id;
    let yo = crate::api(cx).usuario().map(|u| u.id);
    // (estado, si las reglas lo impiden)
    let destinos: Vec<_> = EstadoTarea::TODOS
        .into_iter()
        .filter(|e| *e != t.estado)
        .filter(|e| *e != EstadoTarea::EnRevision || t.tiene_revision())
        .map(|e| (e, motivo_no_mover(t, e, yo).is_some()))
        .collect();
    let arrastrada = TareaArrastrada(t.clone());
    v_flex()
        .id(("tarjeta", id as u64))
        .gap_1()
        .p_2()
        .rounded(cx.theme().radius)
        .border_1()
        .border_color(if marcada {
            cx.theme().primary
        } else {
            cx.theme().border
        })
        .bg(if marcada {
            cx.theme().accent
        } else {
            cx.theme().background
        })
        .hover(|d| d.bg(cx.theme().accent.opacity(0.6)))
        .on_click(al_pulsar)
        .when(mover.is_some(), |d| {
            d.on_drag(arrastrada, |a, _, _, cx| cx.new(|_| a.clone()))
        })
        .child(
            h_flex()
                .gap_1()
                .items_start()
                .child(div().flex_1().min_w_0().text_sm().child(t.titulo.clone()))
                .when_some(mover, |d, mover| {
                    d.child(
                        Button::new(("mover", id as u64))
                            .icon(IconName::EllipsisVertical)
                            .ghost()
                            .xsmall()
                            .tooltip("Mover a…")
                            .dropdown_menu(move |menu, _, _| {
                                destinos.iter().fold(
                                    menu.label("Mover a"),
                                    |menu, (estado, impedido)| {
                                        let (mover, estado) = (mover.clone(), *estado);
                                        menu.item(
                                            PopupMenuItem::new(estado.etiqueta())
                                                .disabled(*impedido)
                                                .on_click(move |_, window, cx| {
                                                    mover(id, estado, window, cx)
                                                }),
                                        )
                                    },
                                )
                            }),
                    )
                }),
        )
        .child(
            h_flex()
                .gap_2()
                .text_xs()
                .text_color(cx.theme().muted_foreground)
                .when(t.prioridad == Prioridad::Alta, |d| {
                    d.child(div().text_color(cx.theme().danger).child("Alta"))
                })
                .children(t.fecha_vencimiento.clone()),
        )
        .into_any_element()
}

/// Una columna por estado con las tarjetas de sus tareas; las admite al soltarlas si las
/// reglas permiten ese estado.
pub(crate) fn columnas_tablero(
    tareas: &[Tarea],
    tarjeta: impl Fn(&Tarea) -> AnyElement,
    mover: Option<MoverTarea>,
    cx: &App,
) -> Vec<AnyElement> {
    let yo = crate::api(cx).usuario().map(|u| u.id);
    columnas(tareas)
        .into_iter()
        .map(|estado| {
            let tarjetas: Vec<_> = tareas
                .iter()
                .filter(|t| t.estado == estado)
                .map(&tarjeta)
                .collect();
            v_flex()
                .id(("columna-destino", estado as u64))
                .w(px(280.))
                .flex_none()
                .h_full()
                .rounded(cx.theme().radius)
                .border_1()
                .border_color(cx.theme().secondary)
                .bg(cx.theme().secondary)
                // Sin `can_drop`: al rechazar, gpui no repinta y la sombra se queda en pantalla.
                // Soltar donde no se puede dice por qué, y la columna no se resalta.
                .when_some(mover.clone(), |d, mover| {
                    d.drag_over::<TareaArrastrada>(move |estilo, a, _, cx| {
                        if a.0.estado == estado || motivo_no_mover(&a.0, estado, yo).is_some() {
                            return estilo;
                        }
                        estilo
                            .bg(cx.theme().drop_target)
                            .border_color(cx.theme().drag_border)
                    })
                    .on_drop(move |a: &TareaArrastrada, window, cx| {
                        mover(a.0.id, estado, window, cx)
                    })
                })
                .child(div().px_3().py_2().text_sm().font_medium().child(format!(
                    "{} · {}",
                    estado.etiqueta(),
                    tarjetas.len()
                )))
                .child(
                    v_flex()
                        .id(("columna", estado as u64))
                        .flex_1()
                        .min_h_0()
                        .overflow_y_scroll()
                        .px_2()
                        .pb_2()
                        .gap_2()
                        .children(tarjetas),
                )
                .into_any_element()
        })
        .collect()
}

/// La abierta que salió de la lista, con lo último del servidor; `None` si ya no existe.
fn conservar(abierta: Tarea, pedida: Option<(i64, Result<Tarea, ErrorApi>)>) -> Option<Tarea> {
    match pedida {
        Some((id, Ok(nueva))) if id == abierta.id => Some(nueva),
        Some((id, Err(e))) if id == abierta.id && matches!(e.estado, Some(403 | 404)) => None,
        _ => Some(abierta),
    }
}

fn alternar(seleccionadas: &mut Vec<i64>, id: i64) {
    match seleccionadas.iter().position(|x| *x == id) {
        Some(i) => {
            seleccionadas.remove(i);
        }
        None => seleccionadas.push(id),
    }
}

impl TareasView {
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let busqueda = cx.new(|cx| InputState::new(window, cx).placeholder("Buscar tareas…"));
        let sub = cx.subscribe_in(&busqueda, window, |this, _, e, window, cx| {
            if matches!(e, InputEvent::PressEnter { .. }) {
                this.cargar(window, cx);
            }
        });
        let mut vista = Self {
            filtros: Filtros {
                estado: Some(EstadoTarea::Pendiente),
                ..Filtros::default()
            },
            catalogo: Catalogo::default(),
            responsables: vec![],
            tags: vec![],
            busqueda,
            ultima_busqueda: String::new(),
            tareas: vec![],
            total: 0,
            seleccion: None,
            retenida: None,
            duplicando: false,
            puede_duplicar: false,
            puede_mover: false,
            permisos_cargados: false,
            en_vuelo: EnVuelo::default(),
            cargando: false,
            error: None,
            revision: 0,
            conversacion: None,
            adjuntos: None,
            tablero: false,
            seleccionando: false,
            seleccionadas: vec![],
            aplicando_lote: false,
            _suscripciones: vec![
                sub,
                al_cambiar(Recurso::Tareas, window, cx, Self::refrescar),
            ],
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

    /// Cualquier cambio de filtro empieza una lista nueva.
    fn aplicar_filtros(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.tareas.clear();
        self.seleccion = None;
        self.seleccionadas.clear();
        self.cargar(window, cx);
    }

    fn cambiar_contexto(
        &mut self,
        contexto: Contexto,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.filtros.contexto = contexto;
        // Los tags y responsables son de cada contexto.
        self.filtros.tag_id = None;
        self.filtros.responsable_id = None;
        self.responsables.clear();
        if let Contexto::Destino(destino) = contexto {
            let api = crate::api(cx);
            cx.spawn(async move |this, cx| {
                let responsables = cx
                    .background_spawn(async move { responsables_de(&api, destino) })
                    .await;
                this.update(cx, |this, cx| {
                    if this.filtros.contexto == contexto {
                        this.responsables = responsables;
                        cx.notify();
                    }
                })
                .ok();
            })
            .detach();
        }
        self.aplicar_filtros(window, cx);
    }

    /// Los tags del contexto: los personales o los de la organización. Las listas que mezclan
    /// organizaciones no filtran por tag.
    fn tags_del_contexto(&self) -> &[Tag] {
        match self.filtros.contexto {
            Contexto::Personales => &self.tags,
            Contexto::Destino(d) => self
                .catalogo
                .organizacion(d.organizacion())
                .map_or(&[], |o| &o.tags),
            _ => &[],
        }
    }

    /// En un equipo con líder solo crean él y sus delegados (RN-22).
    fn puede_crear(&self, cx: &App) -> bool {
        let Contexto::Destino(Destino::Equipo { org, id }) = self.filtros.contexto else {
            return true;
        };
        let yo = crate::api(cx).usuario().map(|u| u.id);
        self.catalogo
            .organizacion(org)
            .and_then(|o| o.equipos.iter().find(|e| e.id == id))
            .is_none_or(|e| e.puede_crear_tareas(yo))
    }

    pub fn cargar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.ultima_busqueda = self.busqueda.read(cx).value().trim().to_string();
        self.pedir(false, window, cx);
    }

    /// Recarga por un cambio en el servidor: sin spinner ni mover lo que se está viendo.
    fn refrescar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        // Con una carga en curso, esta la sustituye y debe comportarse como ella.
        self.pedir(!self.cargando, window, cx);
    }

    /// La tarea del panel de detalle.
    fn abierta(&self) -> Option<Tarea> {
        self.buscar(self.seleccion?).cloned()
    }

    /// En la lista, o la que sigue abierta aunque el filtro no la incluya.
    fn buscar(&self, id: i64) -> Option<&Tarea> {
        self.tareas
            .iter()
            .chain(&self.retenida)
            .find(|t| t.id == id)
    }

    /// Reemplaza la copia local con la que devuelve el servidor.
    fn sustituir(&mut self, t: Tarea) {
        for local in self.tareas.iter_mut().chain(&mut self.retenida) {
            if local.id == t.id {
                *local = t.clone();
            }
        }
    }

    fn pedir(&mut self, silenciosa: bool, window: &mut Window, cx: &mut Context<Self>) {
        if !self.permisos_cargados {
            self.cargar_permisos(cx);
        }
        self.revision += 1;
        let revision = self.revision;
        if !silenciosa {
            self.cargando = true;
            self.error = None;
        }
        cx.notify();

        let api = crate::api(cx);
        let busqueda = self.ultima_busqueda.clone();
        let ruta = ruta_listado(&self.filtros, self.tablero, &busqueda);
        let seleccion = self.seleccion.filter(|_| silenciosa);
        cx.spawn_in(window, async move |this, cx| {
            let (r, fuera, tags) = cx
                .background_spawn(async move {
                    let tags = api.get::<Pagina<Tag>>("/tags?limite=100").map(|p| p.datos);
                    let r = api.get::<Pagina<Tarea>>(&ruta);
                    // Si la abierta ya no sale, se pide aparte: puede seguir existiendo.
                    let fuera = seleccion
                        .filter(|id| matches!(&r, Ok(p) if !p.datos.iter().any(|t| t.id == *id)))
                        .map(|id| (id, api.get::<Tarea>(&format!("/tareas/{id}"))));
                    (r, fuera, tags)
                })
                .await;
            this.update(cx, |this, cx| {
                if this.revision != revision {
                    return;
                }
                this.cargando = false;
                if let Ok(tags) = tags {
                    this.tags = tags;
                }
                match r {
                    Ok(p) => {
                        let abierta = silenciosa.then(|| this.abierta()).flatten();
                        this.error = None;
                        this.total = p.total_elementos;
                        this.tareas = p.datos;
                        for t in &mut this.tareas {
                            this.en_vuelo.aplicar(t);
                        }
                        let tareas = &this.tareas;
                        this.seleccionadas
                            .retain(|id| tareas.iter().any(|t| t.id == *id));
                        this.retenida = abierta
                            .filter(|t| !this.tareas.iter().any(|x| x.id == t.id))
                            .and_then(|t| conservar(t, fuera));
                        if let Some(t) = &mut this.retenida {
                            this.en_vuelo.aplicar(t);
                        }
                        if this.retenida.is_none()
                            && !this.tareas.iter().any(|t| Some(t.id) == this.seleccion)
                        {
                            this.seleccion = this.tareas.first().map(|t| t.id);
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

    /// PUT parcial de la tarea; sustituye la copia local con la respuesta del servidor.
    fn actualizar(
        &mut self,
        id: i64,
        cambios: serde_json::Value,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(
                    async move { api.put::<Tarea>(&format!("/tareas/{id}"), cambios) },
                )
                .await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(t) => this.sustituir(t),
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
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
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.actualizar(id, json!({ "estado": estado.api() }), window, cx);
    }

    fn alternar_subtarea(
        &mut self,
        id: i64,
        indice: usize,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let Some(t) = self.buscar(id) else {
            return;
        };
        // El backend reemplaza la lista entera de subtareas.
        let subtareas: Vec<_> = t
            .subtareas
            .iter()
            .enumerate()
            .map(
                |(i, s)| json!({ "titulo": s.titulo, "completada": s.completada != (i == indice) }),
            )
            .collect();
        self.actualizar(id, json!({ "subtareas": subtareas }), window, cx);
    }

    fn eliminar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.delete(&format!("/tareas/{id}")) })
                .await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(()) => {
                        this.tareas.retain(|t| t.id != id);
                        this.retenida.take_if(|t| t.id == id);
                        this.seleccion = this.tareas.first().map(|t| t.id);
                        window.push_notification(
                            Notification::success("Tarea enviada a la papelera."),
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

    fn alternar_seleccion(&mut self, id: i64, cx: &mut Context<Self>) {
        self.seleccionando = true;
        alternar(&mut self.seleccionadas, id);
        cx.notify();
    }

    fn salir_seleccion(&mut self, cx: &mut Context<Self>) {
        self.seleccionando = false;
        self.seleccionadas.clear();
        cx.notify();
    }

    /// `POST` de lote (requiere red: el modo sin conexión no encola lotes) y recarga.
    fn aplicar_lote(
        &mut self,
        ruta: &'static str,
        mut cuerpo: serde_json::Value,
        exito: &'static str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.seleccionadas.is_empty() || self.aplicando_lote {
            return;
        }
        cuerpo["ids"] = json!(self.seleccionadas);
        let n = self.seleccionadas.len();
        self.aplicando_lote = true;
        cx.notify();
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.post::<serde_json::Value>(ruta, cuerpo) })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.aplicando_lote = false;
                match r {
                    Ok(_) => {
                        this.salir_seleccion(cx);
                        window
                            .push_notification(Notification::success(format!("{exito} ({n})")), cx);
                        this.cargar(window, cx);
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn lote_estado(&mut self, estado: EstadoTarea, window: &mut Window, cx: &mut Context<Self>) {
        let cuerpo = json!({ "accion": "estado", "estado": estado.api() });
        self.aplicar_lote("/tareas/lote", cuerpo, "Estado actualizado", window, cx);
    }

    fn lote_prioridad(
        &mut self,
        prioridad: Prioridad,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let cuerpo = json!({ "accion": "prioridad", "prioridad": prioridad.api() });
        self.aplicar_lote("/tareas/lote", cuerpo, "Prioridad actualizada", window, cx);
    }

    fn confirmar_eliminar_lote(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let n = self.seleccionadas.len();
        if n == 0 {
            return;
        }
        let vista = cx.entity().downgrade();
        window.open_alert_dialog(cx, move |dialog, _, _| {
            let vista = vista.clone();
            dialog
                .title(format!("¿Eliminar {n} tareas?"))
                .child("Las tareas seleccionadas irán a la papelera.")
                .button_props(
                    gpui_kit::component::dialog::DialogButtonProps::default()
                        .ok_text("Eliminar")
                        .ok_variant(gpui_kit::component::button::ButtonVariant::Danger)
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    vista
                        .update(cx, |v, cx| {
                            v.aplicar_lote(
                                "/tareas/lote/eliminar",
                                json!({}),
                                "Tareas enviadas a la papelera",
                                window,
                                cx,
                            )
                        })
                        .ok();
                    true
                })
        });
    }

    fn confirmar_eliminar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let vista = cx.entity().downgrade();
        window.open_alert_dialog(cx, move |dialog, _, _| {
            let vista = vista.clone();
            dialog
                .title("¿Eliminar la tarea?")
                .child("Irá a la papelera; podrás restaurarla durante 30 días.")
                .button_props(
                    gpui_kit::component::dialog::DialogButtonProps::default()
                        .ok_text("Eliminar")
                        .ok_variant(gpui_kit::component::button::ButtonVariant::Danger)
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    vista.update(cx, |v, cx| v.eliminar(id, window, cx)).ok();
                    true
                })
        });
    }

    /// Editor completo (panel lateral); la tarea creada queda seleccionada.
    pub fn abrir_nueva(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        // Sin permiso en el equipo elegido (atajo o paleta), queda como personal.
        let ambito = match self.filtros.contexto {
            Contexto::Destino(d) if self.puede_crear(cx) => Ambito {
                organizacion_id: Some(d.organizacion()),
                proyecto_id: match d {
                    Destino::Proyecto { id, .. } => Some(id),
                    _ => None,
                },
                equipo_id: match d {
                    Destino::Equipo { id, .. } => Some(id),
                    _ => None,
                },
            },
            _ => Ambito::default(),
        };
        // Una tarea no nace entregada.
        let estado = self
            .filtros
            .estado
            .filter(|e| *e != EstadoTarea::EnRevision)
            .unwrap_or(EstadoTarea::Pendiente);
        let vista = cx.entity().downgrade();
        editor_tarea::abrir(
            None,
            ambito,
            estado,
            move |t, window, cx| {
                vista
                    .update(cx, |v, cx| {
                        v.seleccion = Some(t.id);
                        v.cargar(window, cx);
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    /// Abre en el editor una tarea que puede no estar en la lista (enlace o búsqueda del sistema).
    pub fn abrir_por_id(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        let vista = cx.entity().downgrade();
        cx.spawn_in(window, async move |_, cx| {
            let r = cx
                .background_spawn(async move { api.get::<Tarea>(&format!("/tareas/{id}")) })
                .await;
            cx.update(|window, cx| match r {
                Ok(tarea) => editor_tarea::abrir(
                    Some(tarea.clone()),
                    ambito_de(&tarea),
                    tarea.estado,
                    move |_, window, cx| {
                        vista.update(cx, |v, cx| v.cargar(window, cx)).ok();
                    },
                    window,
                    cx,
                ),
                Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
            })
            .ok();
        })
        .detach();
    }

    fn abrir_editar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let Some(tarea) = self.buscar(id).cloned() else {
            return;
        };
        let vista = cx.entity().downgrade();
        let ambito = ambito_de(&tarea);
        editor_tarea::abrir(
            Some(tarea),
            ambito,
            EstadoTarea::Pendiente,
            move |t, _, cx| {
                vista
                    .update(cx, |v, cx| {
                        v.sustituir(t);
                        cx.notify();
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    /// Como móvil: pide un nombre y guarda título, contenido, prioridad, color y subtareas.
    fn guardar_como_plantilla(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let Some(t) = self.buscar(id).cloned() else {
            return;
        };
        let nombre = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("Nombre de la plantilla")
                .default_value(t.titulo.clone())
        });
        nombre.read(cx).focus_handle(cx).focus(window, cx);
        window.open_dialog(cx, move |dialog, _, _| {
            let nombre = nombre.clone();
            let t = t.clone();
            dialog
                .title("Guardar como plantilla")
                .w(px(440.))
                .child(Input::new(&nombre))
                .button_props(
                    gpui_kit::component::dialog::DialogButtonProps::default()
                        .ok_text("Guardar")
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    let texto = nombre.read(cx).value().trim().to_string();
                    if texto.is_empty() {
                        return false;
                    }
                    let cuerpo = json!({
                        "nombre": texto,
                        "titulo": t.titulo,
                        "contenido": t.contenido,
                        "prioridad": t.prioridad.api(),
                        "color": t.color,
                        "subtareas": t.subtareas.iter().map(|s| s.titulo.clone()).collect::<Vec<_>>(),
                    });
                    let api = crate::api(cx);
                    window
                        .spawn(cx, async move |cx| {
                            let r = cx
                                .background_spawn(async move {
                                    api.post::<serde_json::Value>("/plantillas", cuerpo)
                                })
                                .await;
                            cx.update(|window, cx| match r {
                                Ok(_) => window.push_notification(
                                    Notification::success("Plantilla guardada."),
                                    cx,
                                ),
                                Err(e) => {
                                    window.push_notification(Notification::error(e.mensaje), cx)
                                }
                            })
                            .ok();
                        })
                        .detach();
                    true
                })
        });
    }

    fn fila(&self, t: &Tarea, cx: &mut Context<Self>) -> impl IntoElement {
        let id = t.id;
        let marcada = self.seleccionadas.contains(&id);
        let seleccionada = self.seleccion == Some(id) || marcada;
        let completada = t.estado == EstadoTarea::Completada;
        let casilla = if self.seleccionando {
            Checkbox::new(("marcar", id as u64))
                .checked(marcada)
                .on_click(cx.listener(move |this, _: &bool, _, cx| this.alternar_seleccion(id, cx)))
        } else {
            Checkbox::new(("completar", id as u64))
                .checked(completada)
                .on_click(cx.listener(move |this, marcada: &bool, window, cx| {
                    let estado = if *marcada {
                        EstadoTarea::Completada
                    } else {
                        EstadoTarea::Pendiente
                    };
                    this.cambiar_estado(id, estado, window, cx);
                }))
        };
        h_flex()
            .id(("tarea", id as u64))
            .gap_2()
            .px_3()
            .py_2()
            .rounded(cx.theme().radius)
            .when(seleccionada, |d| d.bg(cx.theme().accent))
            .hover(|d| d.bg(cx.theme().accent.opacity(0.6)))
            .on_click(cx.listener(move |this, e: &ClickEvent, _, cx| {
                if this.seleccionando || e.modifiers().secondary(cx) {
                    this.alternar_seleccion(id, cx);
                } else {
                    this.seleccion = Some(id);
                    cx.notify();
                }
            }))
            .child(casilla)
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .truncate()
                    .text_sm()
                    .when(completada, |d| {
                        d.line_through().text_color(cx.theme().muted_foreground)
                    })
                    .child(t.titulo.clone()),
            )
            .when(t.prioridad == Prioridad::Alta, |d| {
                d.child(div().text_xs().text_color(cx.theme().danger).child("Alta"))
            })
            .children(t.fecha_vencimiento.clone().map(|f| {
                div()
                    .text_xs()
                    .text_color(cx.theme().muted_foreground)
                    .child(f)
            }))
    }

    /// Buscador y botones comunes a lista y tablero; el filtro por estado solo en lista.
    fn cabecera(&self, cx: &mut Context<Self>) -> impl IntoElement {
        v_flex()
            .p_3()
            .gap_3()
            .child(
                h_flex()
                    .gap_2()
                    .child(Input::new(&self.busqueda).small().cleanable(true).flex_1())
                    .child(
                        Button::new("seleccionar-tareas")
                            .icon(IconName::ListChecks)
                            .small()
                            .when(self.seleccionando, |b| b.primary())
                            .when(!self.seleccionando, |b| b.outline())
                            .tooltip("Seleccionar varias (Ctrl+clic)")
                            .on_click(cx.listener(|this, _, _, cx| {
                                if this.seleccionando {
                                    this.salir_seleccion(cx);
                                } else {
                                    this.seleccionando = true;
                                    cx.notify();
                                }
                            })),
                    )
                    .child(
                        Button::new("vista-tareas")
                            .icon(if self.tablero {
                                IconName::List
                            } else {
                                IconName::Kanban
                            })
                            .small()
                            .outline()
                            .tooltip(if self.tablero {
                                "Ver como lista"
                            } else {
                                "Ver como tablero"
                            })
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.tablero = !this.tablero;
                                this.cargar(window, cx);
                            })),
                    )
                    .when(self.puede_crear(cx), |d| {
                        d.child(
                            Button::new("nueva-tarea")
                                .icon(IconName::Plus)
                                .small()
                                .tooltip("Nueva tarea (Ctrl+N)")
                                .on_click(
                                    cx.listener(|this, _, window, cx| this.abrir_nueva(window, cx)),
                                ),
                        )
                    }),
            )
            .child(self.barra_filtros(cx))
    }

    /// Los selectores de `BarraFiltrosTareas`; estado y orden solo en la lista.
    fn barra_filtros(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let mut contextos = vec![
            Opcion::Valor("Personales".into(), Contexto::Personales),
            Opcion::Valor("Asignadas a mí".into(), Contexto::Asignadas),
            Opcion::Valor("Asignadas por mí".into(), Contexto::AsignadasPorMi),
            Opcion::Valor("Por revisar".into(), Contexto::PorRevisar),
        ];
        contextos.extend(self.catalogo.destinos(None, Contexto::Destino));
        let estados = FILTROS
            .map(|f| Opcion::Valor(f.map_or("Todos los estados", |e| e.etiqueta()).into(), f));
        let tags = std::iter::once(Opcion::Valor("Todos los tags".into(), None))
            .chain(
                self.tags_del_contexto()
                    .iter()
                    .map(|t| Opcion::Valor(t.nombre.clone().into(), Some(t.id))),
            )
            .collect::<Vec<_>>();
        let responsables = std::iter::once(Opcion::Valor("Todos los responsables".into(), None))
            .chain(
                self.responsables
                    .iter()
                    .map(|(id, nombre)| Opcion::Valor(nombre.clone().into(), Some(*id))),
            )
            .collect::<Vec<_>>();
        h_flex()
            .flex_wrap()
            .gap_2()
            .child(selector(
                "tareas-contexto",
                contextos,
                &self.filtros.contexto,
                Self::cambiar_contexto,
                cx,
            ))
            .when(
                !self.tablero && self.filtros.contexto != Contexto::PorRevisar,
                |d| {
                    d.child(selector(
                        "tareas-estado",
                        estados.to_vec(),
                        &self.filtros.estado,
                        |this, estado, window, cx| {
                            this.filtros.estado = estado;
                            this.aplicar_filtros(window, cx);
                        },
                        cx,
                    ))
                },
            )
            .when(tags.len() > 1, |d| {
                d.child(selector(
                    "tareas-tag",
                    tags,
                    &self.filtros.tag_id,
                    |this, tag, window, cx| {
                        this.filtros.tag_id = tag;
                        this.aplicar_filtros(window, cx);
                    },
                    cx,
                ))
            })
            .when(!self.responsables.is_empty(), |d| {
                d.child(selector(
                    "tareas-responsable",
                    responsables,
                    &self.filtros.responsable_id,
                    |this, responsable, window, cx| {
                        this.filtros.responsable_id = responsable;
                        this.aplicar_filtros(window, cx);
                    },
                    cx,
                ))
            })
            .when(!self.tablero, |d| {
                d.child(selector(
                    "tareas-orden",
                    ORDENES
                        .map(|(valor, texto)| Opcion::Valor(texto.into(), valor))
                        .to_vec(),
                    &self.filtros.orden,
                    |this, orden, window, cx| {
                        this.filtros.orden = orden;
                        this.aplicar_filtros(window, cx);
                    },
                    cx,
                ))
            })
            .child(
                Button::new("tareas-fijadas")
                    .small()
                    .icon(IconName::Pin)
                    .label("Fijadas")
                    .when(self.filtros.fijadas, |b| b.secondary())
                    .when(!self.filtros.fijadas, |b| b.outline())
                    .on_click(cx.listener(|this, _, window, cx| {
                        this.filtros.fijadas = !this.filtros.fijadas;
                        this.aplicar_filtros(window, cx);
                    })),
            )
    }

    /// Acciones sobre las seleccionadas (como `BarraAccionesLote` de la web).
    fn barra_lote(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let n = self.seleccionadas.len();
        let inactiva = n == 0 || self.aplicando_lote;
        let vista = cx.entity().downgrade();
        let vista2 = vista.clone();
        h_flex()
            .gap_2()
            .px_3()
            .py_1p5()
            .border_t_1()
            .border_color(cx.theme().border)
            .bg(cx.theme().secondary)
            .child(
                Button::new("lote-cancelar")
                    .icon(IconName::X)
                    .ghost()
                    .small()
                    .tooltip("Cancelar selección")
                    .on_click(cx.listener(|this, _, _, cx| this.salir_seleccion(cx))),
            )
            .child(div().flex_1().text_sm().child(match n {
                0 => "Elige tareas".to_string(),
                1 => "1 seleccionada".to_string(),
                n => format!("{n} seleccionadas"),
            }))
            .when(self.aplicando_lote, |d| d.child(Spinner::new().small()))
            .child(
                Button::new("lote-estado")
                    .icon(IconName::CircleCheck)
                    .small()
                    .outline()
                    .tooltip("Cambiar estado")
                    .disabled(inactiva)
                    .dropdown_menu(move |menu, _, _| {
                        EstadoTarea::TODOS.into_iter().fold(menu, |menu, estado| {
                            let vista = vista.clone();
                            menu.item(PopupMenuItem::new(estado.etiqueta()).on_click(
                                move |_, window, cx| {
                                    vista
                                        .update(cx, |v, cx| v.lote_estado(estado, window, cx))
                                        .ok();
                                },
                            ))
                        })
                    }),
            )
            .child(
                Button::new("lote-prioridad")
                    .icon(IconName::Flag)
                    .small()
                    .outline()
                    .tooltip("Cambiar prioridad")
                    .disabled(inactiva)
                    .dropdown_menu(move |menu, _, _| {
                        Prioridad::TODAS.into_iter().fold(menu, |menu, prioridad| {
                            let vista = vista2.clone();
                            menu.item(PopupMenuItem::new(prioridad.etiqueta()).on_click(
                                move |_, window, cx| {
                                    vista
                                        .update(cx, |v, cx| v.lote_prioridad(prioridad, window, cx))
                                        .ok();
                                },
                            ))
                        })
                    }),
            )
            .child(
                Button::new("lote-eliminar")
                    .icon(IconName::Delete)
                    .small()
                    .danger()
                    .tooltip("Eliminar seleccionadas")
                    .disabled(inactiva)
                    .on_click(
                        cx.listener(|this, _, window, cx| this.confirmar_eliminar_lote(window, cx)),
                    ),
            )
    }

    fn tablero(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let vista = cx.entity().downgrade();
        let mover = self.puede_mover.then(|| {
            Rc::new(move |id, estado, window: &mut Window, cx: &mut App| {
                vista
                    .update(cx, |v, cx| mover_estado(v, id, estado, window, cx))
                    .ok();
            }) as MoverTarea
        });
        let columnas = columnas_tablero(
            &self.tareas,
            |t| {
                let id = t.id;
                tarjeta(
                    t,
                    self.seleccionadas.contains(&id),
                    // Clic abre el editor (o marca, en modo selección).
                    cx.listener(move |this, e: &ClickEvent, window, cx| {
                        if this.seleccionando || e.modifiers().secondary(cx) {
                            this.alternar_seleccion(id, cx);
                        } else {
                            this.abrir_editar(id, window, cx);
                        }
                    }),
                    mover.clone(),
                    cx,
                )
            },
            mover.clone(),
            cx,
        );
        h_flex()
            .id("tablero-tareas")
            .flex_1()
            .min_h_0()
            .overflow_x_scroll()
            .px_3()
            .pb_3()
            .gap_3()
            .items_start()
            .map(
                |d| match (&self.error, self.cargando && self.tareas.is_empty()) {
                    (Some(e), _) => d.child(Alert::error("error-tablero", e.clone())),
                    (None, true) => d.child(Spinner::new()),
                    _ => d.children(columnas),
                },
            )
    }

    /// Prioridad, fechas, color y tags de la tarea.
    fn metadatos(&self, t: &Tarea, cx: &mut Context<Self>) -> impl IntoElement {
        let tenue = cx.theme().muted_foreground;
        let dato = move |etiqueta: &'static str, valor: String| {
            h_flex()
                .gap_1()
                .text_sm()
                .child(div().text_color(tenue).child(etiqueta))
                .child(valor)
        };
        let tags = t
            .tag_ids
            .iter()
            .filter_map(|id| {
                let de_organizaciones = self.catalogo.organizaciones.iter().flat_map(|o| &o.tags);
                self.tags
                    .iter()
                    .chain(de_organizaciones)
                    .find(|x| x.id == *id)
            })
            .map(|tag| {
                gpui_kit::component::tag::Tag::new()
                    .small()
                    .child(tag.nombre.clone())
                    .into_any_element()
            })
            .collect::<Vec<_>>();
        h_flex()
            .flex_wrap()
            .gap_x_4()
            .gap_y_2()
            .child(dato("Prioridad", t.prioridad.etiqueta().into()))
            .children(t.fecha_inicio.clone().map(|f| dato("Inicio", f)))
            .children(t.fecha_vencimiento.clone().map(|f| dato("Vence", f)))
            .children(
                t.color
                    .as_deref()
                    .map(|c| div().size_3().rounded_full().bg(color_hex(c))),
            )
            .children(tags)
    }

    fn detalle(
        &mut self,
        t: &Tarea,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        let id = t.id;
        let conversacion = ConversacionTarea::para(&mut self.conversacion, t, window, cx);
        let adjuntos = Adjuntos::para(
            &mut self.adjuntos,
            adjuntos::Destino::Tarea(id),
            true,
            window,
            cx,
        );
        let hechas = t.subtareas.iter().filter(|s| s.completada).count();
        v_flex()
            .id("detalle-tarea")
            .size_full()
            .overflow_y_scroll()
            .p_6()
            .gap_4()
            .child(
                h_flex()
                    .gap_2()
                    .items_start()
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .text_xl()
                            .font_semibold()
                            .child(t.titulo.clone()),
                    )
                    .child(
                        Button::new("editar-tarea")
                            .icon(IconName::Pencil)
                            .ghost()
                            .small()
                            .tooltip("Editar")
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.abrir_editar(id, window, cx)
                            })),
                    )
                    // Sin sincronizar aún no existe en el servidor.
                    .when(self.puede_duplicar && id > 0, |d| {
                        d.child(
                            Button::new("duplicar-tarea")
                                .icon(IconName::Copy)
                                .ghost()
                                .small()
                                .tooltip("Duplicar")
                                .loading(self.duplicando)
                                .on_click(cx.listener(move |this, _, window, cx| {
                                    this.duplicar(id, window, cx)
                                })),
                        )
                    })
                    .child(
                        Button::new("plantilla-tarea")
                            .icon(IconName::LayoutTemplate)
                            .ghost()
                            .small()
                            .tooltip("Guardar como plantilla")
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.guardar_como_plantilla(id, window, cx)
                            })),
                    )
                    // Solo las personales se mueven (RN-45); sin conexión aún no existe en el servidor.
                    .when(t.organizacion_id.is_none() && id > 0, |d| {
                        d.child(
                            Button::new("mover-tarea")
                                .icon(IconName::FolderInput)
                                .ghost()
                                .small()
                                .tooltip("Mover a una organización")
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
                    })
                    .child(
                        Button::new("eliminar-tarea")
                            .icon(IconName::Delete)
                            .ghost()
                            .small()
                            .tooltip("Eliminar")
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.confirmar_eliminar(id, window, cx)
                            })),
                    ),
            )
            .child(h_flex().gap_1().children(EstadoTarea::TODOS.map(|estado| {
                Button::new(("estado", estado as u64))
                    .small()
                    .label(estado.etiqueta())
                    .when(estado == t.estado, |b| b.primary())
                    .when(estado != t.estado, |b| b.outline())
                    .on_click(cx.listener(move |this, _, window, cx| {
                        this.cambiar_estado(id, estado, window, cx)
                    }))
            })))
            .child(self.metadatos(t, cx))
            .when(t.bloqueada, |d| {
                d.child(Alert::warning(
                    "bloqueada",
                    "Bloqueada: depende de otra tarea sin completar.",
                ))
            })
            .when(!t.subtareas.is_empty(), |d| {
                d.child(
                    v_flex()
                        .gap_2()
                        .child(
                            div()
                                .text_sm()
                                .font_medium()
                                .child(format!("Subtareas · {hechas}/{}", t.subtareas.len())),
                        )
                        .children(t.subtareas.iter().enumerate().map(|(i, s)| {
                            Checkbox::new(("subtarea", s.id as u64))
                                .label(s.titulo.clone())
                                .checked(s.completada)
                                .on_click(cx.listener(move |this, _, window, cx| {
                                    this.alternar_subtarea(id, i, window, cx)
                                }))
                        })),
                )
            })
            .when(!t.contenido.trim().is_empty(), |d| {
                d.child(
                    TextView::markdown(("contenido-tarea", id as u64), t.contenido.clone())
                        .selectable(true),
                )
            })
            .child(adjuntos)
            .child(conversacion)
    }
}

impl VistaArrastrable for TareasView {
    fn en_vuelo(&mut self) -> &mut EnVuelo {
        &mut self.en_vuelo
    }

    fn tarea_local(&self, id: i64) -> Option<Tarea> {
        self.buscar(id).cloned()
    }

    fn modificar(&mut self, f: &mut dyn FnMut(&mut Tarea)) {
        self.tareas.iter_mut().chain(&mut self.retenida).for_each(f);
    }

    fn guardado(&mut self, _: bool, window: &mut Window, cx: &mut Context<Self>) {
        self.refrescar(window, cx);
    }
}

impl Render for TareasView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let seleccionada = self.abierta();
        if self.tablero {
            return v_flex()
                .size_full()
                .child(self.cabecera(cx))
                .child(self.tablero(cx))
                .when(self.seleccionando, |d| d.child(self.barra_lote(cx)))
                .into_any_element();
        }
        let filas: Vec<_> = self
            .tareas
            .iter()
            .map(|t| self.fila(t, cx).into_any_element())
            .collect();

        let lista = v_flex()
            .size_full()
            .child(self.cabecera(cx))
            .child(
                v_flex()
                    .id("lista-tareas")
                    .flex_1()
                    .min_h_0()
                    .overflow_y_scroll()
                    .px_2()
                    .pb_2()
                    .gap_px()
                    .map(|d| match (&self.error, self.cargando, filas.is_empty()) {
                        (Some(e), _, _) => {
                            d.child(div().p_2().child(Alert::error("error-tareas", e.clone())))
                        }
                        (None, true, true) => {
                            d.child(div().p_4().flex().justify_center().child(Spinner::new()))
                        }
                        (None, false, true) => d.child(
                            div()
                                .p_4()
                                .text_sm()
                                .text_color(cx.theme().muted_foreground)
                                .child("No hay tareas aquí."),
                        ),
                        _ => d.children(filas),
                    }),
            )
            .child(
                div()
                    .px_3()
                    .py_1p5()
                    .border_t_1()
                    .border_color(cx.theme().border)
                    .text_xs()
                    .text_color(cx.theme().muted_foreground)
                    .child(format!("{} tareas", self.total)),
            )
            .when(self.seleccionando, |d| d.child(self.barra_lote(cx)));

        let detalle = seleccionada.map(|t| self.detalle(&t, window, cx).into_any_element());
        h_resizable("tareas-paneles")
            .on_resize(crate::preferencias::guardar_ancho_panel(
                "tareas-paneles",
                0,
            ))
            .child(
                resizable_panel()
                    .size(crate::preferencias::ancho_panel("tareas-paneles", 440., cx))
                    .size_range(px(300.)..px(760.))
                    .child(lista),
            )
            .child(resizable_panel().child(div().size_full().map(|d| {
                match detalle {
                    Some(detalle) => d.child(detalle),
                    None => d
                        .flex()
                        .items_center()
                        .justify_center()
                        .text_color(cx.theme().muted_foreground)
                        .child(
                            v_flex()
                                .items_center()
                                .gap_2()
                                .child("Selecciona una tarea")
                                .child(
                                    Button::new("vacio-nueva")
                                        .label("Nueva tarea")
                                        .disabled(false)
                                        .on_click(cx.listener(|this, _, window, cx| {
                                            this.abrir_nueva(window, cx)
                                        })),
                                ),
                        ),
                }
            })))
            .into_any_element()
    }
}

#[cfg(test)]
mod tests {
    use super::{Contexto, Destino, Filtros, alternar, columnas, conservar, ruta_listado};
    use crate::api::ErrorApi;
    use crate::modelos::{EstadoTarea, Tarea};

    fn tarea(id: i64, equipo_id: Option<i64>) -> Tarea {
        let equipo = equipo_id.map_or("null".into(), |e| e.to_string());
        serde_json::from_str(&format!(
            r#"{{"id":{id},"titulo":"t","contenido":"","estado":"pendiente","prioridad":"media",
            "fechaInicio":null,"fechaVencimiento":null,"color":null,"organizacionId":null,
            "equipoId":{equipo},"proyectoId":null,"subtareas":[],"bloqueada":false}}"#
        ))
        .unwrap()
    }

    #[test]
    fn la_abierta_fuera_del_filtro_se_conserva_mientras_exista() {
        let error = |estado| {
            Err(ErrorApi {
                estado,
                mensaje: String::new(),
            })
        };
        let id = |pedida| conservar(tarea(1, None), pedida).map(|t| t.equipo_id);
        assert_eq!(id(Some((1, Ok(tarea(1, Some(3)))))), Some(Some(3)));
        assert_eq!(id(Some((1, error(Some(404))))), None);
        assert_eq!(id(Some((1, error(None)))), Some(None));
        // Se pidió otra: se eligió una distinta mientras tanto.
        assert_eq!(id(Some((2, error(Some(404))))), Some(None));
    }

    #[test]
    fn arma_la_query_y_el_tablero_ignora_estado_y_orden() {
        let mut f = Filtros {
            contexto: Contexto::Asignadas,
            estado: Some(EstadoTarea::Pendiente),
            orden: "recientes",
            ..Filtros::default()
        };
        assert_eq!(
            ruta_listado(&f, false, ""),
            "/tareas?limite=100&estado=pendiente&asignadas=true&orden=recientes"
        );
        assert_eq!(
            ruta_listado(&f, true, ""),
            "/tareas?limite=100&asignadas=true"
        );
        f.contexto = Contexto::Destino(Destino::Equipo { org: 4, id: 1 });
        f.tag_id = Some(2);
        f.responsable_id = Some(3);
        f.fijadas = true;
        f.orden = "";
        assert_eq!(
            ruta_listado(&f, false, "a b"),
            "/tareas?limite=100&estado=pendiente&equipoId=1&tagId=2&responsableId=3&fijada=true&busqueda=a%20b"
        );
        f.contexto = Contexto::PorRevisar;
        assert!(!ruta_listado(&f, false, "").contains("estado="));
    }

    #[test]
    fn en_revision_solo_con_tareas_de_equipo_o_proyecto() {
        assert!(!columnas(&[tarea(1, None)]).contains(&EstadoTarea::EnRevision));
        let con_equipo = columnas(&[tarea(1, None), tarea(2, Some(7))]);
        assert_eq!(con_equipo, EstadoTarea::TODOS.to_vec());
    }

    #[test]
    fn alternar_marca_y_desmarca_conservando_el_orden() {
        let mut sel = vec![];
        alternar(&mut sel, 3);
        alternar(&mut sel, 5);
        alternar(&mut sel, 3);
        alternar(&mut sel, 1);
        assert_eq!(sel, vec![5, 1]);
    }
}
