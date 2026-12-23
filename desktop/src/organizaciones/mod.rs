//! Organizaciones: maestro-detalle con pestañas para proyectos, equipos, miembros,
//! roles, métricas y ajustes. El menú lateral muestra la elegida.

mod ajustes;
mod datos;
mod equipos;
mod formularios;
mod miembros;
mod notas;
mod proyectos;
mod releases;
mod resumen;
mod roles;

use std::collections::HashMap;
use std::rc::Rc;

use gpui_kit::assets::IconName;
use gpui_kit::component::ActiveTheme;
use gpui_kit::component::alert::Alert;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::dialog::DialogButtonProps;
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::notification::Notification;
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::tab::TabBar;
use gpui_kit::component::*;
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde_json::json;

use crate::conversacion_tarea::PaginaActividad;
use crate::editor_tarea::Ambito;
use crate::metricas::{Contexto, MetricasView};
use crate::modelos::{
    CatalogoPermisosOrganizacion, Equipo, EstadoProyecto, EstadoTarea, InvitacionOrganizacion,
    MiembroOrganizacion, Organizacion, Pagina, Proyecto, RolOrganizacion, Tag, Tarea,
};
use crate::notas::NotasView;

use crate::vistas_tareas::{TareasCambiadas, VistasTareas};

pub(crate) use datos::parsear_color_hex;
use datos::{Fijados, MAX_FIJADOS, alternar_fijado, inicial_texto};
use formularios::abrir_dialogo_organizacion;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum PestanaOrg {
    Resumen,
    Proyectos,
    Tareas,
    Notas,
    Equipos,
    Metricas,
    Miembros,
    Roles,
    Ajustes,
}

impl PestanaOrg {
    pub fn etiqueta(self) -> &'static str {
        match self {
            Self::Resumen => "Resumen",
            Self::Proyectos => "Proyectos",
            Self::Tareas => "Tareas",
            Self::Notas => "Notas",
            Self::Equipos => "Equipos",
            Self::Miembros => "Miembros",
            Self::Roles => "Roles",
            Self::Metricas => "Métricas",
            Self::Ajustes => "Ajustes",
        }
    }
}

/// Pide abrir una tarea en su sección (la abre `Espacio`).
pub struct AbrirTarea(pub i64);
impl EventEmitter<AbrirTarea> for OrganizacionesView {}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreferenciasCuenta {
    #[serde(default)]
    proyectos_fijados: Fijados,
}

/// Lo que se abre dentro de una organización.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DetalleOrg {
    Proyecto(i64),
    Equipo(i64),
}

struct DetalleCargado {
    org: Organizacion,
    proyectos: Vec<Proyecto>,
    equipos: Vec<Equipo>,
    miembros: Vec<MiembroOrganizacion>,
    tags: Vec<Tag>,
    invitaciones: Vec<InvitacionOrganizacion>,
    roles: Vec<RolOrganizacion>,
    catalogo_permisos: Option<CatalogoPermisosOrganizacion>,
    actividad: Option<PaginaActividad>,
    fijados: Option<Fijados>,
}

pub struct OrganizacionesView {
    pub(crate) usuario_actual_id: Option<i64>,
    busqueda: Entity<InputState>,
    organizaciones: Vec<Organizacion>,
    total: i64,
    pub(crate) seleccion: Option<i64>,
    cargando_lista: bool,
    error_lista: Option<SharedString>,
    revision_lista: u64,

    organizacion_detalle: Option<Organizacion>,
    pub(crate) proyectos: Vec<Proyecto>,
    pub(crate) equipos: Vec<Equipo>,
    pub(crate) miembros: Vec<MiembroOrganizacion>,
    pub(crate) invitaciones: Vec<InvitacionOrganizacion>,
    pub(crate) roles: Vec<RolOrganizacion>,
    pub(crate) catalogo_permisos: Option<CatalogoPermisosOrganizacion>,
    pub(crate) tags: Vec<Tag>,
    pub(crate) actividad: Option<PaginaActividad>,
    fijados: Fijados,
    cargando_detalle: bool,
    error_detalle: Option<SharedString>,
    revision_detalle: u64,

    pestana: PestanaOrg,
    pub(crate) filtro_estado_proyecto: Option<EstadoProyecto>,
    pub(crate) proyecto_activo: Option<i64>,
    /// Tareas del proyecto abierto o de la organización (pestaña Tareas).
    vistas: Option<(Entity<VistasTareas>, Subscription)>,
    metricas: Option<Entity<MetricasView>>,
    /// Proyecto elegido en la pestaña Notas.
    notas_proyecto: Option<i64>,
    /// Bóveda de cada proyecto visitado: se conservan para no perder lo que se esté editando.
    notas: HashMap<i64, Entity<NotasView>>,
    /// Releases de cada proyecto visitado (una subida sigue aunque se salga).
    releases: HashMap<i64, Entity<releases::ReleasesView>>,
    /// El proyecto abierto muestra sus releases.
    viendo_releases: bool,

    pub(crate) filtro_tag_equipo: Option<i64>,
    pub(crate) equipo_activo: Option<i64>,
    pub(crate) tareas_equipo: Vec<Tarea>,
    pub(crate) cargando_tareas_equipo: bool,
    pub(crate) error_tareas_equipo: Option<SharedString>,
    revision_tareas_equipo: u64,

    _suscripciones: Vec<Subscription>,
}

impl OrganizacionesView {
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let busqueda =
            cx.new(|cx| InputState::new(window, cx).placeholder("Filtrar organizaciones…"));
        let sub = cx.subscribe_in(&busqueda, window, |this, _, e, window, cx| {
            if matches!(e, InputEvent::PressEnter { .. }) {
                this.cargar(window, cx);
            }
        });
        let mut vista = Self {
            usuario_actual_id: None,
            busqueda,
            organizaciones: vec![],
            total: 0,
            seleccion: crate::preferencias::organizacion_activa(cx),
            cargando_lista: false,
            error_lista: None,
            revision_lista: 0,
            organizacion_detalle: None,
            proyectos: vec![],
            equipos: vec![],
            miembros: vec![],
            invitaciones: vec![],
            roles: vec![],
            catalogo_permisos: None,
            tags: vec![],
            actividad: None,
            fijados: Fijados::new(),
            cargando_detalle: false,
            error_detalle: None,
            revision_detalle: 0,
            pestana: PestanaOrg::Resumen,
            filtro_estado_proyecto: None,
            proyecto_activo: None,
            vistas: None,
            metricas: None,
            notas_proyecto: None,
            notas: HashMap::new(),
            releases: HashMap::new(),
            viendo_releases: false,
            filtro_tag_equipo: None,
            equipo_activo: None,
            tareas_equipo: vec![],
            cargando_tareas_equipo: false,
            error_tareas_equipo: None,
            revision_tareas_equipo: 0,
            _suscripciones: vec![sub],
        };
        vista.cargar(window, cx);
        vista
    }

    pub fn establecer_usuario(&mut self, usuario_id: i64, cx: &mut Context<Self>) {
        self.usuario_actual_id = Some(usuario_id);
        cx.notify();
    }

    /// Hay un proyecto o equipo abierto (lo que «Atrás» cierra antes de cambiar de sección).
    pub fn tiene_detalle(&self) -> bool {
        self.proyecto_activo.is_some() || self.equipo_activo.is_some()
    }

    /// Igual que los botones «← Proyectos» / «← Equipos». Devuelve si había algo que cerrar.
    pub fn cerrar_detalle(&mut self, cx: &mut Context<Self>) -> bool {
        let habia = self.tiene_detalle();
        if self.viendo_releases && self.proyecto_activo.is_some() {
            self.viendo_releases = false;
            cx.notify();
            return true;
        }
        self.proyecto_activo = None;
        self.equipo_activo = None;
        cx.notify();
        habia
    }

    pub fn abrir_nueva(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let weak = cx.entity().downgrade();
        abrir_dialogo_organizacion(None, weak, window, cx);
    }

    pub fn cargar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.revision_lista += 1;
        let revision = self.revision_lista;
        self.cargando_lista = true;
        self.error_lista = None;
        cx.notify();

        let api = crate::api(cx);
        let busqueda = self.busqueda.read(cx).value().trim().to_string();
        let mut ruta = "/organizaciones?limite=50&orden=recientes".to_string();
        if !busqueda.is_empty() {
            ruta.push_str(&format!("&nombre={}", crate::api::codificar(&busqueda)));
        }

        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.get::<Pagina<Organizacion>>(&ruta) })
                .await;
            this.update_in(cx, |this, window, cx| {
                if this.revision_lista != revision {
                    return;
                }
                this.cargando_lista = false;
                match r {
                    Ok(p) => {
                        this.total = p.total_elementos;
                        this.organizaciones = p.datos;
                        if !this
                            .organizaciones
                            .iter()
                            .any(|o| Some(o.id) == this.seleccion)
                        {
                            this.seleccion = this.organizaciones.first().map(|o| o.id);
                            this.limpiar_detalle();
                        }
                        if this.seleccion.is_some() {
                            this.cargar_detalle(window, cx);
                        }
                    }
                    Err(e) => this.error_lista = Some(e.mensaje.into()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    pub(crate) fn seleccionar_y_cargar(
        &mut self,
        org_id: i64,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.seleccion != Some(org_id) {
            self.seleccion = Some(org_id);
            self.limpiar_detalle();
        }
        self.cargar(window, cx);
    }

    /// Abre un proyecto o equipo desde fuera de la sección (búsqueda global).
    pub fn abrir_detalle(
        &mut self,
        org_id: i64,
        detalle: DetalleOrg,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        // Con un filtro escrito, la organización podría no salir en la lista.
        // shortcut: la lista trae las 50 más recientes; paginarla si alguien pertenece a más.
        self.busqueda
            .update(cx, |e, cx| e.set_value(String::new(), window, cx));
        self.seleccion = Some(org_id);
        self.limpiar_detalle();
        match detalle {
            DetalleOrg::Proyecto(id) => {
                self.pestana = PestanaOrg::Proyectos;
                self.proyecto_activo = Some(id);
            }
            DetalleOrg::Equipo(id) => {
                self.pestana = PestanaOrg::Equipos;
                self.equipo_activo = Some(id);
            }
        }
        self.cargar(window, cx);
    }

    /// Pestaña Notas del proyecto, de cualquier organización.
    fn ir_a_notas(
        &mut self,
        org_id: i64,
        proyecto_id: i64,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.busqueda
            .update(cx, |e, cx| e.set_value(String::new(), window, cx));
        self.seleccion = Some(org_id);
        self.limpiar_detalle();
        self.pestana = PestanaOrg::Notas;
        self.notas_proyecto = Some(proyecto_id);
        self.cargar(window, cx);
    }

    fn seleccionar(&mut self, org_id: i64, window: &mut Window, cx: &mut Context<Self>) {
        if self.seleccion == Some(org_id) {
            return;
        }
        self.seleccion = Some(org_id);
        self.limpiar_detalle();
        self.cargar_detalle(window, cx);
    }

    fn limpiar_detalle(&mut self) {
        self.organizacion_detalle = None;
        self.proyectos.clear();
        self.equipos.clear();
        self.miembros.clear();
        self.invitaciones.clear();
        self.roles.clear();
        self.catalogo_permisos = None;
        self.tags.clear();
        self.actividad = None;
        self.error_detalle = None;
        self.pestana = PestanaOrg::Resumen;
        self.proyecto_activo = None;
        self.viendo_releases = false;
        self.vistas = None;
        self.metricas = None;
        self.notas_proyecto = None;
        self.equipo_activo = None;
        self.tareas_equipo.clear();
        self.filtro_estado_proyecto = None;
        self.filtro_tag_equipo = None;
    }

    pub(crate) fn cargar_detalle(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(org_id) = self.seleccion else {
            return;
        };
        crate::preferencias::recordar_organizacion_activa(org_id, cx);
        self.revision_detalle += 1;
        let revision = self.revision_detalle;
        self.cargando_detalle = true;
        self.error_detalle = None;
        cx.notify();

        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    let org = api.get::<Organizacion>(&format!("/organizaciones/{org_id}"))?;
                    let proyectos =
                        api.get::<Vec<Proyecto>>(&format!("/organizaciones/{org_id}/proyectos"))?;
                    let equipos =
                        api.get::<Vec<Equipo>>(&format!("/organizaciones/{org_id}/equipos"))?;
                    let miembros = api.get::<Vec<MiembroOrganizacion>>(&format!(
                        "/organizaciones/{org_id}/miembros"
                    ))?;
                    let tags = api
                        .get::<Pagina<Tag>>(&format!("/organizaciones/{org_id}/tags?limite=100"))
                        .map(|p| p.datos)
                        .unwrap_or_default();
                    let invitaciones = if org.puede("miembros:invitar") {
                        api.get::<Vec<InvitacionOrganizacion>>(&format!(
                            "/organizaciones/{org_id}/invitaciones"
                        ))
                        .unwrap_or_default()
                    } else {
                        vec![]
                    };
                    let (roles, catalogo_permisos) = if org.puede("roles:gestionar") {
                        let r = api
                            .get::<Vec<RolOrganizacion>>(&format!("/organizaciones/{org_id}/roles"))
                            .unwrap_or_default();
                        let c = api
                            .get::<CatalogoPermisosOrganizacion>(&format!(
                                "/organizaciones/{org_id}/roles/catalogo"
                            ))
                            .ok();
                        (r, c)
                    } else {
                        (vec![], None)
                    };
                    let actividad = api
                        .get::<PaginaActividad>(&format!(
                            "/tareas/actividad?organizacionId={org_id}&limite=12"
                        ))
                        .ok();
                    let fijados = api
                        .get::<PreferenciasCuenta>("/preferencias")
                        .map(|p| p.proyectos_fijados)
                        .ok();

                    Ok::<DetalleCargado, crate::api::ErrorApi>(DetalleCargado {
                        org,
                        proyectos,
                        equipos,
                        miembros,
                        tags,
                        invitaciones,
                        roles,
                        catalogo_permisos,
                        actividad,
                        fijados,
                    })
                })
                .await;

            this.update_in(cx, |this, window, cx| {
                if this.revision_detalle != revision {
                    return;
                }
                this.cargando_detalle = false;
                match r {
                    Ok(det) => {
                        if let Some(local) =
                            this.organizaciones.iter_mut().find(|o| o.id == det.org.id)
                        {
                            *local = det.org.clone();
                        }
                        this.organizacion_detalle = Some(det.org);
                        this.proyectos = det.proyectos;
                        this.equipos = det.equipos;
                        this.miembros = det.miembros;
                        this.tags = det.tags;
                        this.invitaciones = det.invitaciones;
                        this.roles = det.roles;
                        this.catalogo_permisos = det.catalogo_permisos;
                        this.actividad = det.actividad;
                        if let Some(fijados) = det.fijados {
                            this.fijados = fijados;
                        }
                        // Se vuelve a crear al mostrarla, con los nombres recién cargados.
                        this.metricas = None;

                        if let Some(pid) = this.proyecto_activo
                            && !this.proyectos.iter().any(|p| p.id == pid)
                        {
                            this.proyecto_activo = None;
                        }
                        if let Some((vistas, _)) = &this.vistas {
                            vistas.update(cx, |v, cx| v.cargar(window, cx));
                        }
                        if this.viendo_releases
                            && let Some(releases) =
                                this.proyecto_activo.and_then(|id| this.releases.get(&id))
                        {
                            releases.update(cx, |v, cx| v.cargar(window, cx));
                        }
                        if this.pestana == PestanaOrg::Notas {
                            this.recargar_notas(window, cx);
                        }
                        if let Some(eid) = this.equipo_activo {
                            if this.equipos.iter().any(|e| e.id == eid) {
                                this.cargar_tareas_equipo(eid, window, cx);
                            } else {
                                this.equipo_activo = None;
                            }
                        }
                    }
                    Err(e) => this.error_detalle = Some(e.mensaje.into()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    pub fn pestana(&self) -> PestanaOrg {
        self.pestana
    }

    pub fn abrir_pestana(&mut self, pestana: PestanaOrg, cx: &mut Context<Self>) {
        self.proyecto_activo = None;
        self.equipo_activo = None;
        self.pestana = pestana;
        cx.notify();
    }

    /// La que muestra el menú lateral.
    pub fn organizacion_activa(&self) -> Option<&Organizacion> {
        let id = self.seleccion?;
        self.organizaciones.iter().find(|o| o.id == id)
    }

    pub fn proyecto_activo(&self) -> Option<i64> {
        self.proyecto_activo
    }

    /// Proyectos fijados de la organización que siguen existiendo, en su orden.
    pub fn proyectos_fijados(&self) -> Vec<&Proyecto> {
        self.ids_fijados()
            .iter()
            .filter_map(|id| self.proyectos.iter().find(|p| p.id == *id))
            .collect()
    }

    fn ids_fijados(&self) -> &[i64] {
        self.seleccion
            .and_then(|id| self.fijados.get(&id))
            .map_or(&[], Vec::as_slice)
    }

    /// Estrella que fija el proyecto; con el máximo alcanzado solo deja desfijar.
    pub(crate) fn boton_fijar(&self, proyecto_id: i64, cx: &mut Context<Self>) -> Button {
        let ids = self.ids_fijados();
        let fijado = ids.contains(&proyecto_id);
        let lleno = !fijado && ids.len() >= MAX_FIJADOS;
        Button::new(("fijar-proyecto", proyecto_id as u64))
            .ghost()
            .small()
            .icon(if fijado {
                Icon::new(IconName::StarFill).text_color(cx.theme().warning)
            } else {
                Icon::new(IconName::Star)
            })
            .tooltip(if fijado {
                "Desfijar proyecto".to_string()
            } else if lleno {
                format!("Máximo {MAX_FIJADOS} proyectos fijados")
            } else {
                "Fijar proyecto".to_string()
            })
            .disabled(lleno)
            .on_click(cx.listener(move |this, _, w, cx| this.alternar_fijado(proyecto_id, w, cx)))
    }

    fn alternar_fijado(&mut self, proyecto_id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let Some(org_id) = self.seleccion else {
            return;
        };
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    // Parte de lo guardado en la cuenta para no pisar lo fijado en otro dispositivo.
                    let mut fijados = api
                        .get::<PreferenciasCuenta>("/preferencias")?
                        .proyectos_fijados;
                    alternar_fijado(&mut fijados, org_id, proyecto_id);
                    api.put::<PreferenciasCuenta>(
                        "/preferencias",
                        json!({ "proyectosFijados": fijados }),
                    )
                })
                .await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(p) => this.fijados = p.proyectos_fijados,
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    pub(crate) fn abrir_tarea(&mut self, id: i64, _: &mut Window, cx: &mut Context<Self>) {
        cx.emit(AbrirTarea(id));
    }

    pub fn abrir_proyecto(&mut self, pid: i64, cx: &mut Context<Self>) {
        self.pestana = PestanaOrg::Proyectos;
        self.equipo_activo = None;
        self.proyecto_activo = Some(pid);
        self.viendo_releases = false;
        cx.notify();
    }

    /// Vistas de tareas del ámbito; se conservan mientras no cambie.
    pub(crate) fn vistas_tareas(
        &mut self,
        ambito: Ambito,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Entity<VistasTareas> {
        if let Some((vistas, _)) = &self.vistas
            && vistas.read(cx).ambito == ambito
        {
            return vistas.clone();
        }
        let vistas = cx.new(|cx| VistasTareas::new(ambito, window, cx));
        let sub = cx.subscribe(&vistas, |this, _, _: &TareasCambiadas, cx| {
            this.metricas = None;
            this.recargar_proyectos(cx);
        });
        self.vistas = Some((vistas.clone(), sub));
        vistas
    }

    /// Pone al día el progreso de los proyectos; si falla, queda el anterior.
    fn recargar_proyectos(&mut self, cx: &mut Context<Self>) {
        let Some(org_id) = self.seleccion else {
            return;
        };
        let api = crate::api(cx);
        cx.spawn(async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    api.get::<Vec<Proyecto>>(&format!("/organizaciones/{org_id}/proyectos"))
                })
                .await;
            this.update(cx, |this, cx| {
                if let Ok(proyectos) = r
                    && this.seleccion == Some(org_id)
                {
                    this.proyectos = proyectos;
                    cx.notify();
                }
            })
            .ok();
        })
        .detach();
    }

    fn metricas(
        &mut self,
        org_id: i64,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Entity<MetricasView> {
        if let Some(m) = &self.metricas {
            return m.clone();
        }
        let contexto = Contexto {
            proyectos: self.proyectos.clone(),
            equipos: self
                .equipos
                .iter()
                .map(|e| (e.id, e.nombre.clone()))
                .collect(),
            miembros: self
                .miembros
                .iter()
                .map(|m| (m.usuario_id, m.nombre.clone()))
                .collect(),
        };
        let m = cx.new(|cx| MetricasView::new(Some(org_id), contexto, window, cx));
        self.metricas = Some(m.clone());
        m
    }

    pub(crate) fn abrir_equipo(&mut self, eid: i64, window: &mut Window, cx: &mut Context<Self>) {
        self.equipo_activo = Some(eid);
        self.cargar_tareas_equipo(eid, window, cx);
    }

    pub(crate) fn cargar_tareas_equipo(
        &mut self,
        eid: i64,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.revision_tareas_equipo += 1;
        let revision = self.revision_tareas_equipo;
        self.cargando_tareas_equipo = true;
        self.error_tareas_equipo = None;
        cx.notify();

        let api = crate::api(cx);
        let ruta = format!("/tareas?limite=100&equipoId={eid}");
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.get::<Pagina<Tarea>>(&ruta) })
                .await;
            this.update(cx, |this, cx| {
                if this.revision_tareas_equipo != revision {
                    return;
                }
                this.cargando_tareas_equipo = false;
                match r {
                    Ok(p) => this.tareas_equipo = p.datos,
                    Err(e) => this.error_tareas_equipo = Some(e.mensaje.into()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    pub(crate) fn cambiar_estado_tarea(
        &mut self,
        tarea_id: i64,
        estado: EstadoTarea,
        equipo_id: i64,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        let cuerpo = json!({ "estado": estado.api() });
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    api.put::<Tarea>(&format!("/tareas/{tarea_id}"), cuerpo)
                })
                .await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(actualizada) => {
                        if let Some(local) = this
                            .tareas_equipo
                            .iter_mut()
                            .find(|t| t.id == actualizada.id)
                        {
                            *local = actualizada;
                        }
                        this.cargar_tareas_equipo(equipo_id, window, cx);
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    pub(crate) fn confirmar_eliminar_organizacion(
        &mut self,
        org_id: i64,
        nombre: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        let titulo = format!("¿Eliminar «{nombre}»?");
        confirmar_peligro(
            titulo,
            "Ningún miembro podrá volver a verla. Solo se recupera desde la base de datos.",
            "Eliminar",
            move |window, cx| {
                vista
                    .update(cx, |v, cx| {
                        v.ejecutar_delete(
                            format!("/organizaciones/{org_id}"),
                            "Organización eliminada.",
                            true,
                            window,
                            cx,
                        );
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    pub(crate) fn confirmar_eliminar_proyecto(
        &mut self,
        org_id: i64,
        proyecto_id: i64,
        nombre: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        let titulo = format!("¿Eliminar el proyecto «{nombre}»?");
        confirmar_peligro(
            titulo,
            "Sus tareas pasan a la organización y sus notas, a quien las creó.",
            "Eliminar",
            move |window, cx| {
                vista
                    .update(cx, |v, cx| {
                        v.proyecto_activo = None;
                        v.ejecutar_delete(
                            format!("/organizaciones/{org_id}/proyectos/{proyecto_id}"),
                            "Proyecto eliminado.",
                            false,
                            window,
                            cx,
                        );
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    pub(crate) fn confirmar_eliminar_equipo(
        &mut self,
        org_id: i64,
        equipo_id: i64,
        nombre: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        let titulo = format!("¿Eliminar el equipo «{nombre}»?");
        confirmar_peligro(
            titulo,
            "Sus tareas pasan a la organización, con sus responsables. Sus miembros siguen en la organización.",
            "Eliminar",
            move |window, cx| {
                vista
                    .update(cx, |v, cx| {
                        v.equipo_activo = None;
                        v.ejecutar_delete(
                            format!("/organizaciones/{org_id}/equipos/{equipo_id}"),
                            "Equipo eliminado.",
                            false,
                            window,
                            cx,
                        );
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    pub(crate) fn confirmar_eliminar_rol(
        &mut self,
        org_id: i64,
        rol_id: i64,
        nombre: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        let titulo = format!("¿Eliminar el rol «{nombre}»?");
        confirmar_peligro(
            titulo,
            "Quienes lo tengan perderán sus permisos en el acto.",
            "Eliminar",
            move |window, cx| {
                vista
                    .update(cx, |v, cx| {
                        v.ejecutar_delete(
                            format!("/organizaciones/{org_id}/roles/{rol_id}"),
                            "Rol eliminado.",
                            false,
                            window,
                            cx,
                        );
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    pub(crate) fn confirmar_delegar_admin(
        &mut self,
        org_id: i64,
        usuario_id: i64,
        nombre: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        let titulo = format!("¿Hacer administrador a {nombre}?");
        let exito = format!("{nombre} es ahora el administrador.");
        confirmar_peligro(
            titulo,
            "Solo hay un administrador: tú pasarás a ser un miembro normal.",
            "Delegar",
            move |window, cx| {
                let exito = exito.clone();
                vista
                    .update(cx, |v, cx| {
                        v.delegar_admin(org_id, usuario_id, exito, window, cx);
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    fn delegar_admin(
        &mut self,
        org_id: i64,
        usuario_id: i64,
        exito: String,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    api.post::<serde_json::Value>(
                        &format!("/organizaciones/{org_id}/delegar"),
                        json!({ "usuarioId": usuario_id }),
                    )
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

    pub(crate) fn confirmar_quitar_miembro(
        &mut self,
        org_id: i64,
        usuario_id: i64,
        nombre: &str,
        es_salir: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        let titulo = if es_salir {
            "¿Salir de la organización?".to_string()
        } else {
            format!("¿Expulsar a {nombre}?")
        };
        let mensaje = if es_salir {
            format!("Dejarás de ver «{nombre}». Para volver necesitarás otra invitación.")
        } else {
            "Perderá el acceso; para volver necesitará otra invitación.".to_string()
        };
        let exito = if es_salir {
            format!("Saliste de {nombre}.")
        } else {
            format!("{nombre} ya no es miembro.")
        };
        confirmar_peligro(
            titulo,
            mensaje,
            if es_salir { "Salir" } else { "Expulsar" },
            move |window, cx| {
                vista
                    .update(cx, |v, cx| {
                        v.ejecutar_delete(
                            format!("/organizaciones/{org_id}/miembros/{usuario_id}"),
                            exito.clone(),
                            es_salir,
                            window,
                            cx,
                        );
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    pub(crate) fn reenviar_invitacion(
        &mut self,
        org_id: i64,
        inv_id: i64,
        email: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        let exito = format!("Invitación reenviada a {email}.");
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    api.post_vacio(&format!(
                        "/organizaciones/{org_id}/invitaciones/{inv_id}/reenviar"
                    ))
                })
                .await;
            this.update_in(cx, |this, window, cx| match r {
                Ok(()) => {
                    window.push_notification(Notification::success(exito), cx);
                    this.cargar_detalle(window, cx);
                }
                Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
            })
            .ok();
        })
        .detach();
    }

    pub(crate) fn confirmar_cancelar_invitacion(
        &mut self,
        org_id: i64,
        inv_id: i64,
        email: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        confirmar_peligro(
            "¿Cancelar invitación?",
            format!("El enlace enviado a {email} dejará de funcionar."),
            "Cancelar invitación",
            move |window, cx| {
                vista
                    .update(cx, |v, cx| {
                        v.ejecutar_delete(
                            format!("/organizaciones/{org_id}/invitaciones/{inv_id}"),
                            "Invitación cancelada.",
                            false,
                            window,
                            cx,
                        );
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    fn ejecutar_delete(
        &mut self,
        ruta: String,
        exito: impl Into<SharedString>,
        recargar_lista: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        let exito: SharedString = exito.into();
        cx.spawn_in(window, async move |this, cx| {
            let r = cx.background_spawn(async move { api.delete(&ruta) }).await;
            this.update_in(cx, |this, window, cx| match r {
                Ok(()) => {
                    window.push_notification(Notification::success(exito), cx);
                    if recargar_lista {
                        this.seleccion = None;
                        this.limpiar_detalle();
                        this.cargar(window, cx);
                    } else {
                        this.cargar_detalle(window, cx);
                    }
                }
                Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
            })
            .ok();
        })
        .detach();
    }

    fn pestanas_visibles(org: &Organizacion) -> Vec<PestanaOrg> {
        let mut tabs = vec![
            PestanaOrg::Resumen,
            PestanaOrg::Proyectos,
            PestanaOrg::Tareas,
            PestanaOrg::Notas,
            PestanaOrg::Equipos,
            PestanaOrg::Metricas,
            PestanaOrg::Miembros,
        ];
        if org.puede("roles:gestionar") {
            tabs.push(PestanaOrg::Roles);
        }
        if org.puede("organizacion:editar") || org.is_admin {
            tabs.push(PestanaOrg::Ajustes);
        }
        tabs
    }

    fn fila_organizacion(&self, org: &Organizacion, cx: &mut Context<Self>) -> impl IntoElement {
        let id = org.id;
        let seleccionada = self.seleccion == Some(id);
        let color_avatar = parsear_color_hex(org.color.as_deref());
        let rol = if org.is_admin { "Admin" } else { "Miembro" };
        let desc = org.descripcion.trim();
        let subtitulo = if desc.is_empty() {
            rol.to_string()
        } else {
            format!("{rol} · {desc}")
        };

        h_flex()
            .id(("organizacion", id as u64))
            .gap_2p5()
            .px_3()
            .py_2()
            .rounded(cx.theme().radius)
            .when(seleccionada, |d| d.bg(cx.theme().accent))
            .hover(|d| d.bg(cx.theme().accent.opacity(0.6)))
            .on_click(cx.listener(move |this, _, window, cx| {
                this.seleccionar(id, window, cx);
            }))
            .child(
                div()
                    .size_8()
                    .rounded_full()
                    .flex_shrink_0()
                    .flex()
                    .items_center()
                    .justify_center()
                    .text_xs()
                    .font_semibold()
                    .map(|d| match color_avatar {
                        Some(c) => d.bg(c).text_color(gpui_kit::white()),
                        None => d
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
                    .child(
                        div()
                            .text_sm()
                            .font_medium()
                            .truncate()
                            .child(org.nombre.clone()),
                    )
                    .child(
                        div()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .truncate()
                            .child(subtitulo),
                    ),
            )
    }

    fn render_detalle(&mut self, window: &mut Window, cx: &mut Context<Self>) -> AnyElement {
        let Some(org) = self.organizacion_detalle.clone().or_else(|| {
            self.seleccion
                .and_then(|id| self.organizaciones.iter().find(|o| o.id == id))
                .cloned()
        }) else {
            if self.cargando_detalle {
                return div()
                    .size_full()
                    .flex()
                    .items_center()
                    .justify_center()
                    .child(Spinner::new())
                    .into_any_element();
            }
            if let Some(err) = &self.error_detalle {
                return div()
                    .p_6()
                    .child(Alert::error("err-detalle-org", err.clone()))
                    .into_any_element();
            }
            return div()
                .size_full()
                .flex()
                .items_center()
                .justify_center()
                .text_color(cx.theme().muted_foreground)
                .child(
                    v_flex()
                        .items_center()
                        .gap_2()
                        .child("Selecciona una organización")
                        .child(
                            Button::new("vacio-nueva-org")
                                .label("Nueva organización")
                                .on_click(cx.listener(|this, _, w, cx| this.abrir_nueva(w, cx))),
                        ),
                )
                .into_any_element();
        };

        // Un proyecto abierto es una página propia, sin la cabecera de la organización.
        if let Some(pid) = self.proyecto_activo
            && let Some(proyecto) = self.proyectos.iter().find(|p| p.id == pid).cloned()
        {
            if self.viendo_releases {
                return proyectos::render_releases(self, org.id, &proyecto, window, cx);
            }
            return proyectos::render_detalle_proyecto(self, &org, &proyecto, window, cx);
        }

        let tabs = Self::pestanas_visibles(&org);
        let pestana_actual = if tabs.contains(&self.pestana) {
            self.pestana
        } else {
            PestanaOrg::Resumen
        };
        let indice = tabs.iter().position(|&t| t == pestana_actual).unwrap_or(0);
        let color_avatar = parsear_color_hex(org.color.as_deref());

        let cuerpo: AnyElement = if self.cargando_detalle && self.organizacion_detalle.is_none() {
            div()
                .size_full()
                .flex()
                .items_center()
                .justify_center()
                .child(Spinner::new())
                .into_any_element()
        } else if let Some(err) = &self.error_detalle
            && self.organizacion_detalle.is_none()
        {
            div()
                .p_6()
                .child(Alert::error("err-detalle-org", err.clone()))
                .into_any_element()
        } else {
            match pestana_actual {
                PestanaOrg::Resumen => resumen::render_resumen(self, cx),
                PestanaOrg::Tareas => {
                    let ambito = Ambito {
                        organizacion_id: Some(org.id),
                        ..Ambito::default()
                    };
                    div()
                        .size_full()
                        .p_6()
                        .child(self.vistas_tareas(ambito, window, cx))
                        .into_any_element()
                }
                PestanaOrg::Metricas => self.metricas(org.id, window, cx).into_any_element(),
                PestanaOrg::Notas => notas::render_notas(self, &org, window, cx),
                PestanaOrg::Proyectos => proyectos::render_proyectos(self, &org, cx),
                PestanaOrg::Equipos => equipos::render_equipos(self, &org, cx),
                PestanaOrg::Miembros => miembros::render_miembros(self, &org, cx),
                PestanaOrg::Roles => roles::render_roles(self, &org, cx),
                PestanaOrg::Ajustes => ajustes::render_ajustes(&org, cx),
            }
        };

        let tabs_click = tabs.clone();
        v_flex()
            .size_full()
            .child(
                v_flex()
                    .px_6()
                    .pt_4()
                    .gap_3()
                    .border_b_1()
                    .border_color(cx.theme().border)
                    .child(
                        h_flex()
                            .gap_3()
                            .justify_between()
                            .child(
                                h_flex()
                                    .gap_3()
                                    .flex_1()
                                    .min_w_0()
                                    .child(
                                        div()
                                            .size_9()
                                            .rounded_full()
                                            .flex_shrink_0()
                                            .flex()
                                            .items_center()
                                            .justify_center()
                                            .text_sm()
                                            .font_semibold()
                                            .map(|d| match color_avatar {
                                                Some(c) => d.bg(c).text_color(gpui_kit::white()),
                                                None => d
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
                                            .child(
                                                div()
                                                    .text_lg()
                                                    .font_semibold()
                                                    .truncate()
                                                    .child(org.nombre.clone()),
                                            )
                                            .when(!org.descripcion.trim().is_empty(), |col| {
                                                col.child(
                                                    div()
                                                        .text_xs()
                                                        .text_color(cx.theme().muted_foreground)
                                                        .truncate()
                                                        .child(org.descripcion.trim().to_string()),
                                                )
                                            }),
                                    ),
                            )
                            .child(
                                Button::new("recargar-org-detalle")
                                    .icon(IconName::RefreshCw)
                                    .ghost()
                                    .small()
                                    .tooltip("Recargar organización")
                                    .on_click(cx.listener(|this, _, w, cx| {
                                        this.cargar_detalle(w, cx);
                                    })),
                            ),
                    )
                    .child(
                        TabBar::new("tabs-organizacion")
                            .underline()
                            .small()
                            .selected_index(indice)
                            .children(tabs.iter().map(|t| t.etiqueta()))
                            .on_click(cx.listener(move |this, i: &usize, window, cx| {
                                if let Some(&tab) = tabs_click.get(*i) {
                                    this.pestana = tab;
                                    cx.notify();
                                    if tab == PestanaOrg::Notas {
                                        this.recargar_notas(window, cx);
                                    }
                                }
                            })),
                    ),
            )
            .child(div().flex_1().min_h_0().child(cuerpo))
            .into_any_element()
    }
}

impl Render for OrganizacionesView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let filas: Vec<_> = self
            .organizaciones
            .iter()
            .map(|o| self.fila_organizacion(o, cx).into_any_element())
            .collect();
        let conteo = if self.total == 1 {
            "1 organización".to_string()
        } else {
            format!("{} organizaciones", self.total)
        };

        let lista = v_flex()
            .w(px(300.))
            .h_full()
            .flex_shrink_0()
            .border_r_1()
            .border_color(cx.theme().border)
            .child(
                h_flex()
                    .p_3()
                    .gap_2()
                    .child(Input::new(&self.busqueda).small().cleanable(true).flex_1())
                    .child(
                        Button::new("nueva-organizacion")
                            .icon(IconName::Plus)
                            .small()
                            .tooltip("Nueva organización")
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.abrir_nueva(window, cx);
                            })),
                    ),
            )
            .child(
                v_flex()
                    .id("lista-organizaciones")
                    .flex_1()
                    .min_h_0()
                    .overflow_y_scroll()
                    .px_2()
                    .pb_2()
                    .gap_px()
                    .map(
                        |d| match (&self.error_lista, self.cargando_lista, filas.is_empty()) {
                            (Some(e), _, _) => {
                                d.child(div().p_2().child(Alert::error("error-orgs", e.clone())))
                            }
                            (None, true, true) => {
                                d.child(div().p_4().flex().justify_center().child(Spinner::new()))
                            }
                            (None, false, true) => d.child(
                                div()
                                    .p_4()
                                    .text_sm()
                                    .text_color(cx.theme().muted_foreground)
                                    .child("No hay organizaciones aquí."),
                            ),
                            _ => d.children(filas),
                        },
                    ),
            )
            .child(
                div()
                    .px_3()
                    .py_1p5()
                    .border_t_1()
                    .border_color(cx.theme().border)
                    .text_xs()
                    .text_color(cx.theme().muted_foreground)
                    .child(conteo),
            );

        h_flex()
            .items_stretch()
            .size_full()
            .when(self.proyecto_activo.is_none(), |d| d.child(lista))
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .h_full()
                    .child(self.render_detalle(window, cx)),
            )
    }
}

fn confirmar_peligro(
    titulo: impl Into<SharedString>,
    mensaje: impl Into<SharedString>,
    accion: &'static str,
    al_confirmar: impl Fn(&mut Window, &mut App) + 'static,
    window: &mut Window,
    cx: &mut App,
) {
    let titulo: SharedString = titulo.into();
    let mensaje: SharedString = mensaje.into();
    let al_confirmar = Rc::new(al_confirmar);
    window.open_alert_dialog(cx, move |dialog, _, _| {
        let titulo = titulo.clone();
        let mensaje = mensaje.clone();
        let cb = al_confirmar.clone();
        dialog
            .title(titulo)
            .child(mensaje)
            .button_props(
                DialogButtonProps::default()
                    .ok_text(accion)
                    .ok_variant(gpui_kit::component::button::ButtonVariant::Danger)
                    .show_cancel(true)
                    .cancel_text("Cancelar"),
            )
            .on_ok(move |_, window, cx| {
                cb(window, cx);
                true
            })
    });
}
