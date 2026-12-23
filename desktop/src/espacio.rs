//! Espacio de trabajo: sidebar persistente + sección activa, atajos y paleta de comandos.

use std::rc::Rc;
use std::time::Duration;

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    badge::Badge,
    button::ButtonVariants as _,
    kbd::Kbd,
    menu::{DropdownMenu as _, PopupMenuItem},
    notification::Notification,
    sidebar::{Sidebar, SidebarFooter, SidebarGroup, SidebarHeader, SidebarMenu, SidebarMenuItem},
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;

use crate::calendario::CalendarioView;
use crate::inicio::InicioView;
use crate::metricas::{Contexto, MetricasView};
use crate::modelos::Usuario;
use crate::notas::{NotaDeProyecto, NotasView};
use crate::notificaciones::{EventoNotificaciones, NotificacionesView};
use crate::organizaciones::{
    AbrirTarea, DetalleOrg, OrganizacionesView, PestanaOrg, parsear_color_hex,
};
use crate::paleta::Paleta;
use crate::papelera::PapeleraView;
use crate::perfil::{EventoPerfil, PerfilView};
use crate::plantillas::PlantillasView;
use crate::recordatorios::RecordatoriosView;
use crate::sistema::{Enlace, EnlacePendiente};
use crate::tags::TagsView;
use crate::tareas::TareasView;

actions!(
    cosmoflow,
    [
        IrAInicio,
        IrATareas,
        IrANotas,
        IrACalendario,
        IrAOrganizaciones,
        IrANotificaciones,
        IrAPerfil,
        IrAConfiguracion,
        IrARecordatorios,
        Atras,
        AbrirPaleta,
        AbrirEnlacePendiente,
        NuevaTarea,
        Recargar,
        CerrarSesion
    ]
);

const CONTEXTO: &str = "Espacio";

pub fn registrar_atajos(cx: &mut App) {
    let m = if cx.platform_info().is_mac() {
        "cmd"
    } else {
        "ctrl"
    };
    let atajo = |tecla: &str| -> &'static str { format!("{m}-{tecla}").leak() };
    cx.bind_keys([
        KeyBinding::new(atajo("1"), IrAInicio, Some(CONTEXTO)),
        KeyBinding::new(atajo("2"), IrATareas, Some(CONTEXTO)),
        KeyBinding::new(atajo("3"), IrANotas, Some(CONTEXTO)),
        KeyBinding::new(atajo("4"), IrACalendario, Some(CONTEXTO)),
        KeyBinding::new(atajo("5"), IrAOrganizaciones, Some(CONTEXTO)),
        KeyBinding::new(atajo("6"), IrANotificaciones, Some(CONTEXTO)),
        KeyBinding::new(atajo(","), IrAConfiguracion, Some(CONTEXTO)),
        KeyBinding::new(atajo("k"), AbrirPaleta, Some(CONTEXTO)),
        KeyBinding::new(atajo("n"), NuevaTarea, Some(CONTEXTO)),
        KeyBinding::new(atajo("r"), Recargar, Some(CONTEXTO)),
        KeyBinding::new(atajo("7"), IrARecordatorios, Some(CONTEXTO)),
        // Atrás como en los navegadores: Alt+← (Windows/Linux) y Cmd+[ (macOS).
        KeyBinding::new(
            if cx.platform_info().is_mac() {
                "cmd-["
            } else {
                "alt-left"
            },
            Atras,
            Some(CONTEXTO),
        ),
    ]);
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Seccion {
    Inicio,
    Tareas,
    Notas,
    Calendario,
    Metricas,
    Organizaciones,
    Notificaciones,
    Tags,
    Plantillas,
    Recordatorios,
    Papelera,
    Perfil,
    Configuracion,
}

/// Pasos que recuerda «Atrás»; más allá se descartan los más viejos.
const MAX_HISTORIAL: usize = 50;
/// Cada cuánto se comprueba la conexión y se envían los cambios hechos sin ella.
const INTERVALO_SINCRONIZACION: Duration = Duration::from_secs(10);

pub enum EventoEspacio {
    SesionCerrada,
}
impl EventEmitter<EventoEspacio> for Espacio {}

pub type Comando = Rc<dyn Fn(&mut Espacio, &mut Window, &mut Context<Espacio>)>;

pub struct Espacio {
    usuario: Usuario,
    seccion: Seccion,
    /// Secciones visitadas, para «Atrás» (la última es la anterior a la actual).
    historial: Vec<Seccion>,
    // Inicio, notificaciones (contador de la campana) y organizaciones (menú lateral) se crean
    // al entrar; el resto, al visitarlas.
    inicio: Entity<InicioView>,
    notificaciones: Entity<NotificacionesView>,
    tareas: Option<Entity<TareasView>>,
    notas: Option<Entity<NotasView>>,
    calendario: Option<Entity<CalendarioView>>,
    organizaciones: Entity<OrganizacionesView>,
    metricas: Option<Entity<MetricasView>>,
    tags: Option<Entity<TagsView>>,
    plantillas: Option<Entity<PlantillasView>>,
    recordatorios: Option<Entity<RecordatoriosView>>,
    papelera: Option<Entity<PapeleraView>>,
    perfil: Option<Entity<PerfilView>>,
    no_leidas: usize,
    /// Estado del modo sin conexión que pinta la barra superior.
    sin_conexion: bool,
    pendientes: usize,
    sincronizando: bool,
    foco: FocusHandle,
    _suscripciones: Vec<Subscription>,
    _sincronizacion: Task<()>,
    /// Conexión de tiempo real; se suelta antes de cerrar la sesión.
    eventos: Option<crate::eventos::Escucha>,
}

impl Espacio {
    pub fn new(usuario: Usuario, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let foco = cx.focus_handle();
        foco.focus(window, cx);
        let notificaciones = cx.new(|cx| NotificacionesView::new(window, cx));
        let no_leidas = notificaciones.read(cx).no_leidas();
        let sub_notifs = cx.subscribe(
            &notificaciones,
            |this, _, evento: &EventoNotificaciones, cx| {
                if this.no_leidas != evento.no_leidas {
                    this.no_leidas = evento.no_leidas;
                    crate::sistema::insignia(this.no_leidas, cx);
                    cx.notify();
                }
            },
        );
        crate::sistema::insignia(no_leidas, cx);
        let usuario_id = usuario.id;
        let organizaciones = cx.new(|cx| {
            let mut v = OrganizacionesView::new(window, cx);
            v.establecer_usuario(usuario_id, cx);
            v
        });
        // El menú lateral sale de ella: organización elegida, pestaña y proyectos fijados.
        let obs_orgs = cx.observe(&organizaciones, |_, _, cx| cx.notify());
        let sub_orgs = cx.subscribe_in(
            &organizaciones,
            window,
            |this, _, AbrirTarea(id): &AbrirTarea, window, cx| this.abrir_tarea(*id, window, cx),
        );
        // Enlace con el que se lanzó la app (o que llegó antes del login).
        cx.defer_in(window, |this, window, cx| {
            this.abrir_enlace_pendiente(window, cx)
        });
        let api = crate::api(cx);
        let _sincronizacion = cx.spawn_in(window, async move |this, cx| {
            // Al entrar: lo pendiente de otra sesión y la copia para trabajar sin red.
            let api_inicio = api.clone();
            cx.background_spawn(async move {
                let _ = api_inicio.sincronizar();
                api_inicio.precargar();
            })
            .await;
            loop {
                if this.update(cx, |e, cx| e.refrescar_conexion(cx)).is_err() {
                    break;
                }
                cx.background_executor()
                    .timer(INTERVALO_SINCRONIZACION)
                    .await;
                if api.sin_conexion() || api.pendientes() > 0 {
                    let viva = this
                        .update_in(cx, |e, window, cx| e.sincronizar(false, window, cx))
                        .is_ok();
                    if !viva {
                        break;
                    }
                }
            }
        });
        Self {
            usuario,
            seccion: Seccion::Inicio,
            historial: Vec::new(),
            inicio: cx.new(|cx| InicioView::new(window, cx)),
            notificaciones,
            tareas: None,
            notas: None,
            calendario: None,
            organizaciones,
            metricas: None,
            tags: None,
            plantillas: None,
            recordatorios: None,
            papelera: None,
            perfil: None,
            no_leidas,
            sin_conexion: false,
            pendientes: 0,
            sincronizando: false,
            foco,
            _suscripciones: vec![sub_notifs, obs_orgs, sub_orgs],
            _sincronizacion,
            eventos: Some(crate::eventos::escuchar(window, cx)),
        }
    }

    fn refrescar_conexion(&mut self, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        let (sin_conexion, pendientes) = (api.sin_conexion(), api.pendientes());
        if (sin_conexion, pendientes) != (self.sin_conexion, self.pendientes) {
            self.sin_conexion = sin_conexion;
            self.pendientes = pendientes;
            cx.notify();
        }
    }

    /// Envía lo hecho sin conexión y, si vuelve la red, recarga la sección y la copia local.
    /// `avisar`: lo pidió la persona (botón o paleta), así que se informa del resultado.
    fn sincronizar(&mut self, avisar: bool, window: &mut Window, cx: &mut Context<Self>) {
        if self.sincronizando {
            return;
        }
        self.sincronizando = true;
        cx.notify();
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let (estaba_sin_red, r) = cx
                .background_spawn(async move {
                    let estaba_sin_red = api.sin_conexion();
                    if estaba_sin_red {
                        // Sondea la red: si responde, ya queda la copia al día.
                        api.precargar();
                    }
                    let r = if api.sin_conexion() {
                        Err(None)
                    } else {
                        api.sincronizar().map_err(|e| Some(e.mensaje))
                    };
                    if !api.sin_conexion() && matches!(r, Ok(n) if n > 0) {
                        api.precargar();
                    }
                    (estaba_sin_red, r)
                })
                .await;
            this.update_in(cx, |e, window, cx| {
                e.sincronizando = false;
                e.refrescar_conexion(cx);
                let enviados = *r.as_ref().unwrap_or(&0);
                if (estaba_sin_red && !e.sin_conexion) || enviados > 0 {
                    e.recargar(window, cx);
                }
                let aviso = match r {
                    Ok(n) if n > 0 => Some(Notification::success(format!(
                        "Se sincronizaron {n} cambios hechos sin conexión."
                    ))),
                    Ok(_) if avisar => Some(Notification::success("Todo está sincronizado.")),
                    Err(None) if avisar => Some(Notification::warning(
                        "Sigues sin conexión. Los cambios se enviarán cuando vuelva.",
                    )),
                    Err(Some(m)) if avisar => {
                        Some(Notification::error(format!("No se pudo sincronizar: {m}")))
                    }
                    _ => None,
                };
                if let Some(aviso) = aviso {
                    window.push_notification(aviso, cx);
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Devuelve la vista de la ranura y la crea (y carga) la primera vez que se pide.
    fn vista<V: 'static>(
        ranura: &mut Option<Entity<V>>,
        window: &mut Window,
        cx: &mut Context<Self>,
        crear: impl FnOnce(&mut Window, &mut Context<V>) -> V,
    ) -> Entity<V> {
        ranura
            .get_or_insert_with(|| cx.new(|cx| crear(window, cx)))
            .clone()
    }

    fn tareas(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Entity<TareasView> {
        Self::vista(&mut self.tareas, window, cx, TareasView::new)
    }

    fn notas(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Entity<NotasView> {
        if let Some(vista) = &self.notas {
            return vista.clone();
        }
        let vista = cx.new(|cx| NotasView::new(window, cx));
        // Una nota de proyecto (búsqueda global o enlace) se abre en su organización.
        let sub = cx.subscribe_in(
            &vista,
            window,
            |this, _, nota: &NotaDeProyecto, window, cx| {
                this.ir(Seccion::Organizaciones, cx);
                this.organizaciones
                    .update(cx, |v, cx| v.abrir_nota(nota, window, cx));
            },
        );
        self._suscripciones.push(sub);
        self.notas.insert(vista).clone()
    }

    fn calendario(
        &mut self,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Entity<CalendarioView> {
        Self::vista(&mut self.calendario, window, cx, CalendarioView::new)
    }

    fn tags(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Entity<TagsView> {
        Self::vista(&mut self.tags, window, cx, TagsView::new)
    }

    fn plantillas(
        &mut self,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Entity<PlantillasView> {
        Self::vista(&mut self.plantillas, window, cx, PlantillasView::new)
    }

    fn recordatorios(
        &mut self,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Entity<RecordatoriosView> {
        Self::vista(&mut self.recordatorios, window, cx, RecordatoriosView::new)
    }

    fn papelera(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Entity<PapeleraView> {
        Self::vista(&mut self.papelera, window, cx, PapeleraView::new)
    }

    fn metricas(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Entity<MetricasView> {
        Self::vista(&mut self.metricas, window, cx, |window, cx| {
            MetricasView::new(None, Contexto::default(), window, cx)
        })
    }

    fn perfil(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Entity<PerfilView> {
        if let Some(perfil) = &self.perfil {
            return perfil.clone();
        }
        let configuracion = self.seccion == Seccion::Configuracion;
        let perfil = cx.new(|cx| {
            let mut v = PerfilView::new(window, cx);
            v.mostrar_configuracion(configuracion, cx);
            v
        });
        self._suscripciones
            .push(
                cx.subscribe(&perfil, |_, _, evento: &EventoPerfil, cx| match evento {
                    EventoPerfil::SesionCerrada => cx.emit(EventoEspacio::SesionCerrada),
                }),
            );
        self.perfil = Some(perfil.clone());
        perfil
    }

    fn ir(&mut self, seccion: Seccion, cx: &mut Context<Self>) {
        if seccion != self.seccion {
            self.historial.push(self.seccion);
            if self.historial.len() > MAX_HISTORIAL {
                self.historial.remove(0);
            }
        }
        self.mostrar(seccion, cx);
    }

    /// Cierra primero el detalle abierto dentro de la sección (proyecto o equipo) y, si no hay,
    /// vuelve a la sección anterior.
    fn atras(&mut self, cx: &mut Context<Self>) {
        if self.seccion == Seccion::Organizaciones
            && self.organizaciones.update(cx, |v, cx| v.cerrar_detalle(cx))
        {
            return;
        }
        if let Some(previa) = self.historial.pop() {
            self.mostrar(previa, cx);
        }
    }

    /// Cambia de sección sin tocar el historial.
    fn mostrar(&mut self, seccion: Seccion, cx: &mut Context<Self>) {
        // Perfil y Configuración son pestañas de la misma vista: ir a una abre su pestaña.
        if matches!(seccion, Seccion::Perfil | Seccion::Configuracion)
            && let Some(perfil) = &self.perfil
        {
            perfil.update(cx, |v, cx| {
                v.mostrar_configuracion(seccion == Seccion::Configuracion, cx)
            });
        }
        self.seccion = seccion;
        cx.notify();
    }

    fn puede_ir_atras(&self, cx: &App) -> bool {
        !self.historial.is_empty()
            || (self.seccion == Seccion::Organizaciones
                && self.organizaciones.read(cx).tiene_detalle())
    }

    fn recargar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        match self.seccion {
            Seccion::Inicio => self.inicio.update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Tareas => self
                .tareas(window, cx)
                .update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Notas => self
                .notas(window, cx)
                .update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Calendario => self
                .calendario(window, cx)
                .update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Metricas => self
                .metricas(window, cx)
                .update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Organizaciones => self.organizaciones.update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Notificaciones => self.notificaciones.update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Tags => self
                .tags(window, cx)
                .update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Plantillas => self
                .plantillas(window, cx)
                .update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Recordatorios => self
                .recordatorios(window, cx)
                .update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Papelera => self
                .papelera(window, cx)
                .update(cx, |v, cx| v.cargar(window, cx)),
            Seccion::Perfil | Seccion::Configuracion => self
                .perfil(window, cx)
                .update(cx, |v, cx| v.cargar(window, cx)),
        }
    }

    fn nueva_tarea(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.ir(Seccion::Tareas, cx);
        self.tareas(window, cx)
            .update(cx, |v, cx| v.abrir_nueva(window, cx));
    }

    fn abrir_enlace_pendiente(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(enlace) = cx.try_global::<EnlacePendiente>().and_then(|p| p.0) else {
            return;
        };
        cx.set_global(EnlacePendiente(None));
        match enlace {
            Enlace::NuevaTarea => self.nueva_tarea(window, cx),
            Enlace::TareaRapida => crate::tarea_rapida::abrir(cx),
            Enlace::Tarea(id) => self.abrir_tarea(id, window, cx),
            Enlace::Nota(id) => self.abrir_nota(id, window, cx),
        }
    }

    pub fn abrir_tarea(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        self.ir(Seccion::Tareas, cx);
        self.tareas(window, cx)
            .update(cx, |v, cx| v.abrir_por_id(id, window, cx));
    }

    pub fn abrir_nota(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        self.ir(Seccion::Notas, cx);
        self.notas(window, cx)
            .update(cx, |v, cx| v.abrir_por_id(id, window, cx));
    }

    pub fn abrir_recordatorio(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        self.ir(Seccion::Recordatorios, cx);
        self.recordatorios(window, cx)
            .update(cx, |v, cx| v.abrir_por_id(id, window, cx));
    }

    pub fn abrir_en_organizacion(
        &mut self,
        org_id: i64,
        detalle: DetalleOrg,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.ir(Seccion::Organizaciones, cx);
        self.organizaciones
            .update(cx, |v, cx| v.abrir_detalle(org_id, detalle, window, cx));
    }

    fn ir_a_organizacion(&mut self, pestana: PestanaOrg, cx: &mut Context<Self>) {
        self.ir(Seccion::Organizaciones, cx);
        self.organizaciones
            .update(cx, |v, cx| v.abrir_pestana(pestana, cx));
    }

    fn nueva_nota(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.ir(Seccion::Notas, cx);
        self.notas(window, cx)
            .update(cx, |v, cx| v.abrir_nueva(window, cx));
    }

    fn nuevo_recordatorio(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.ir(Seccion::Recordatorios, cx);
        self.recordatorios(window, cx)
            .update(cx, |v, cx| v.abrir_formulario(None, window, cx));
    }

    fn nueva_organizacion(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.ir(Seccion::Organizaciones, cx);
        self.organizaciones
            .update(cx, |v, cx| v.abrir_nueva(window, cx));
    }

    fn cerrar_sesion(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        self.eventos = None;
        cx.spawn_in(window, async move |this, cx| {
            cx.background_spawn(async move { api.logout() }).await;
            this.update(cx, |_, cx| cx.emit(EventoEspacio::SesionCerrada))
                .ok();
        })
        .detach();
    }

    fn comandos() -> Vec<(&'static str, IconName, Comando)> {
        let ir = |etiqueta, icono, seccion: Seccion| -> (&'static str, IconName, Comando) {
            (etiqueta, icono, Rc::new(move |e, _, cx| e.ir(seccion, cx)))
        };
        vec![
            ir("Ir a pendientes", IconName::CircleDot, Seccion::Inicio),
            ir(
                "Ir a recordatorios",
                IconName::AlarmClock,
                Seccion::Recordatorios,
            ),
            ir("Ir a papelera", IconName::Trash, Seccion::Papelera),
            ir(
                "Ir a calendario",
                IconName::CalendarDays,
                Seccion::Calendario,
            ),
            ir(
                "Ir a organizaciones",
                IconName::Building2,
                Seccion::Organizaciones,
            ),
            ir(
                "Ir a mis métricas",
                IconName::ChartColumn,
                Seccion::Metricas,
            ),
            (
                "Ir a proyectos de la organización",
                IconName::Folder,
                Rc::new(|e, _, cx| e.ir_a_organizacion(PestanaOrg::Proyectos, cx)),
            ),
            (
                "Ir a métricas de la organización",
                IconName::ChartColumn,
                Rc::new(|e, _, cx| e.ir_a_organizacion(PestanaOrg::Metricas, cx)),
            ),
            ir("Ir a tags", IconName::Tag, Seccion::Tags),
            ir(
                "Ir a plantillas",
                IconName::LayoutTemplate,
                Seccion::Plantillas,
            ),
            ir("Ir a perfil", IconName::User, Seccion::Perfil),
            ir(
                "Ir a configuración",
                IconName::Settings,
                Seccion::Configuracion,
            ),
            (
                "Ir a tareas",
                IconName::ListTodo,
                Rc::new(|e, _, cx| e.ir(Seccion::Tareas, cx)),
            ),
            (
                "Ir a notas",
                IconName::StickyNote,
                Rc::new(|e, _, cx| e.ir(Seccion::Notas, cx)),
            ),
            (
                "Ir a notificaciones",
                IconName::Bell,
                Rc::new(|e, _, cx| e.ir(Seccion::Notificaciones, cx)),
            ),
            (
                "Nueva tarea",
                IconName::Plus,
                Rc::new(|e, w, cx| e.nueva_tarea(w, cx)),
            ),
            (
                "Nueva nota",
                IconName::FilePlus,
                Rc::new(|e, w, cx| e.nueva_nota(w, cx)),
            ),
            (
                "Nuevo recordatorio",
                IconName::AlarmClock,
                Rc::new(|e, w, cx| e.nuevo_recordatorio(w, cx)),
            ),
            (
                "Atrás",
                IconName::ArrowLeft,
                Rc::new(|e, _, cx| e.atras(cx)),
            ),
            (
                "Nueva organización",
                IconName::Building2,
                Rc::new(|e, w, cx| e.nueva_organizacion(w, cx)),
            ),
            (
                "Recargar",
                IconName::RefreshCw,
                Rc::new(|e, w, cx| e.recargar(w, cx)),
            ),
            (
                "Sincronizar cambios sin conexión",
                IconName::CloudUpload,
                Rc::new(|e, w, cx| e.sincronizar(true, w, cx)),
            ),
            (
                "Abrir en la web",
                IconName::Globe,
                Rc::new(|_, _, cx| {
                    let _ = open::that_detached(crate::api(cx).url_web());
                }),
            ),
            (
                "Cerrar sesión",
                IconName::LogOut,
                Rc::new(|e, w, cx| e.cerrar_sesion(w, cx)),
            ),
        ]
    }

    fn abrir_paleta(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        Paleta::abrir(cx.entity().downgrade(), Self::comandos(), window, cx);
    }
}

impl Render for Espacio {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let item =
            |etiqueta: &'static str, icono: IconName, seccion: Seccion, cx: &mut Context<Self>| {
                let espacio = cx.entity().downgrade();
                SidebarMenuItem::new(etiqueta)
                    .icon(icono)
                    .active(self.seccion == seccion)
                    .on_click(move |_, _, cx| {
                        espacio.update(cx, |e, cx| e.ir(seccion, cx)).ok();
                    })
            };
        // Mismos grupos, nombres de icono y orden que el menú lateral de la web.
        let personal = SidebarMenu::new().children([
            item("Pendientes", IconName::CircleDot, Seccion::Inicio, cx),
            item("Tareas", IconName::ListTodo, Seccion::Tareas, cx),
            item(
                "Calendario",
                IconName::CalendarDays,
                Seccion::Calendario,
                cx,
            ),
            item(
                "Recordatorios",
                IconName::AlarmClock,
                Seccion::Recordatorios,
                cx,
            ),
            item("Notas", IconName::StickyNote, Seccion::Notas, cx),
            item("Métricas", IconName::ChartColumn, Seccion::Metricas, cx),
            item("Tags", IconName::Tag, Seccion::Tags, cx),
            item(
                "Plantillas",
                IconName::LayoutTemplate,
                Seccion::Plantillas,
                cx,
            ),
            item("Papelera", IconName::Trash, Seccion::Papelera, cx),
        ]);
        let grupos_organizacion = self.grupos_organizacion(cx);
        let contenido: AnyElement = match self.seccion {
            Seccion::Inicio => self.inicio.clone().into_any_element(),
            Seccion::Tareas => self.tareas(window, cx).into_any_element(),
            Seccion::Notas => self.notas(window, cx).into_any_element(),
            Seccion::Calendario => self.calendario(window, cx).into_any_element(),
            Seccion::Organizaciones => self.organizaciones.clone().into_any_element(),
            Seccion::Metricas => self.metricas(window, cx).into_any_element(),
            Seccion::Notificaciones => self.notificaciones.clone().into_any_element(),
            Seccion::Tags => self.tags(window, cx).into_any_element(),
            Seccion::Plantillas => self.plantillas(window, cx).into_any_element(),
            Seccion::Recordatorios => self.recordatorios(window, cx).into_any_element(),
            Seccion::Papelera => self.papelera(window, cx).into_any_element(),
            Seccion::Perfil | Seccion::Configuracion => self.perfil(window, cx).into_any_element(),
        };

        h_flex()
            .id("espacio")
            .size_full()
            .track_focus(&self.foco)
            .key_context(CONTEXTO)
            .on_action(cx.listener(|e, _: &IrAInicio, _, cx| e.ir(Seccion::Inicio, cx)))
            .on_action(cx.listener(|e, _: &IrATareas, _, cx| e.ir(Seccion::Tareas, cx)))
            .on_action(cx.listener(|e, _: &IrANotas, _, cx| e.ir(Seccion::Notas, cx)))
            .on_action(cx.listener(|e, _: &IrACalendario, _, cx| e.ir(Seccion::Calendario, cx)))
            .on_action(
                cx.listener(|e, _: &IrAOrganizaciones, _, cx| e.ir(Seccion::Organizaciones, cx)),
            )
            .on_action(cx.listener(|e, _: &IrAPerfil, _, cx| e.ir(Seccion::Perfil, cx)))
            .on_action(
                cx.listener(|e, _: &IrAConfiguracion, _, cx| e.ir(Seccion::Configuracion, cx)),
            )
            .on_action(
                cx.listener(|e, _: &IrANotificaciones, _, cx| e.ir(Seccion::Notificaciones, cx)),
            )
            .on_action(
                cx.listener(|e, _: &IrARecordatorios, _, cx| e.ir(Seccion::Recordatorios, cx)),
            )
            .on_action(cx.listener(|e, _: &Atras, _, cx| e.atras(cx)))
            .on_action(cx.listener(|e, _: &AbrirPaleta, w, cx| e.abrir_paleta(w, cx)))
            .on_action(cx.listener(|e, _: &NuevaTarea, w, cx| e.nueva_tarea(w, cx)))
            .on_action(
                cx.listener(|e, _: &AbrirEnlacePendiente, w, cx| e.abrir_enlace_pendiente(w, cx)),
            )
            .on_action(cx.listener(|e, _: &Recargar, w, cx| e.recargar(w, cx)))
            .on_action(cx.listener(|e, _: &CerrarSesion, w, cx| e.cerrar_sesion(w, cx)))
            .child(
                Sidebar::new("navegacion")
                    .w(px(232.))
                    .header(
                        SidebarHeader::new()
                            // macOS pinta los semáforos encima del sidebar.
                            .when(cfg!(target_os = "macos"), |h| h.mt_6())
                            .child(
                                h_flex().gap_2p5().child(marca(cx)).child(
                                    div()
                                        .text_color(cx.theme().sidebar_accent_foreground)
                                        .font_semibold()
                                        .child("Cosmoflow"),
                                ),
                            ),
                    )
                    .child(SidebarGroup::new("Personal").child(personal))
                    .children(grupos_organizacion)
                    .footer(SidebarFooter::new().child(self.menu_usuario(cx))),
            )
            .child(
                v_flex()
                    .flex_1()
                    .min_w_0()
                    .h_full()
                    .child(self.barra_superior(window, cx))
                    .child(div().flex_1().min_h_0().child(contenido)),
            )
    }
}

/// Isotipo de la web (`Marca.tsx`): hexágono blanco sobre un cuadrado índigo.
fn marca(cx: &App) -> impl IntoElement {
    div()
        .size_7()
        .flex_shrink_0()
        .flex()
        .items_center()
        .justify_center()
        .rounded(cx.theme().radius)
        .bg(cx.theme().primary)
        .text_color(cx.theme().primary_foreground)
        .child(Icon::new(IconName::Hexagon).small())
}

impl Espacio {
    /// Menú de la organización elegida (como la web: resumen, proyectos, tareas, equipos y
    /// métricas), sus proyectos fijados y el acceso a todas.
    fn grupos_organizacion(&self, cx: &mut Context<Self>) -> Vec<SidebarGroup<SidebarMenu>> {
        let orgs = self.organizaciones.read(cx);
        let en_seccion = self.seccion == Seccion::Organizaciones;
        let abierto = orgs.proyecto_activo().filter(|_| en_seccion);
        let fijados = orgs.proyectos_fijados();
        let mut grupos = vec![];
        let mut activa_en_menu = false;

        if let Some(org) = orgs.organizacion_activa() {
            let pestanas = [
                (PestanaOrg::Resumen, IconName::LayoutDashboard),
                (PestanaOrg::Proyectos, IconName::Folder),
                (PestanaOrg::Tareas, IconName::ListTodo),
                (PestanaOrg::Notas, IconName::StickyNote),
                (PestanaOrg::Equipos, IconName::Users),
                (PestanaOrg::Metricas, IconName::ChartColumn),
            ];
            let fijado_abierto = abierto.is_some_and(|id| fijados.iter().any(|p| p.id == id));
            let menu = SidebarMenu::new().children(pestanas.map(|(pestana, icono)| {
                let activa = en_seccion && !fijado_abierto && orgs.pestana() == pestana;
                activa_en_menu |= activa || fijado_abierto;
                let espacio = cx.entity().downgrade();
                SidebarMenuItem::new(pestana.etiqueta())
                    .id(("menu-org", pestana as u64))
                    .icon(icono)
                    .active(activa)
                    .on_click(move |_, _, cx| {
                        espacio
                            .update(cx, |e, cx| e.ir_a_organizacion(pestana, cx))
                            .ok();
                    })
            }));
            let (url, nombre, color) = (
                org.avatar_url.clone(),
                org.nombre.clone(),
                org.color.clone(),
            );
            grupos.push(
                SidebarGroup::new(org.nombre.clone())
                    .suffix(move |_, cx| {
                        crate::avatares::avatar(
                            url.as_deref(),
                            &nombre,
                            color.as_deref(),
                            px(20.),
                            cx,
                        )
                    })
                    .child(menu),
            );
        }
        if !fijados.is_empty() {
            let menu = SidebarMenu::new().children(fijados.into_iter().map(|p| {
                let id = p.id;
                let espacio = cx.entity().downgrade();
                let mut icono = Icon::new(IconName::Folder);
                if let Some(color) = parsear_color_hex(p.color.as_deref()) {
                    icono = icono.text_color(color);
                }
                SidebarMenuItem::new(p.nombre.clone())
                    .id(("menu-fijado", id as u64))
                    .icon(icono)
                    .active(abierto == Some(id))
                    .on_click(move |_, _, cx| {
                        espacio
                            .update(cx, |e, cx| {
                                e.ir(Seccion::Organizaciones, cx);
                                e.organizaciones
                                    .update(cx, |v, cx| v.abrir_proyecto(id, cx));
                            })
                            .ok();
                    })
            }));
            grupos.push(SidebarGroup::new("Proyectos fijados").child(menu));
        }
        let espacio = cx.entity().downgrade();
        let todas = SidebarMenuItem::new("Organizaciones")
            .icon(IconName::Building2)
            .active(en_seccion && !activa_en_menu)
            .on_click(move |_, _, cx| {
                espacio
                    .update(cx, |e, cx| {
                        // La lista para elegir otra no se ve con un proyecto abierto.
                        e.organizaciones.update(cx, |v, cx| v.cerrar_detalle(cx));
                        e.ir(Seccion::Organizaciones, cx)
                    })
                    .ok();
            });
        grupos.push(SidebarGroup::new("Colaboración").child(SidebarMenu::new().child(todas)));
        grupos
    }

    /// Nombre y email en el pie del sidebar; al pulsar abre Perfil, Configuración y Cerrar sesión.
    fn menu_usuario(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let espacio = cx.entity().downgrade();
        // `ghost` usa el `accent` de la página (casi blanco en modo claro); el sidebar siempre es oscuro.
        let tema = cx.theme();
        let colores = button::ButtonCustomVariant::new(cx)
            .color(tema.transparent)
            .foreground(tema.sidebar_foreground)
            .hover(tema.sidebar_accent)
            .active(tema.sidebar_accent);
        button::Button::new("menu-usuario")
            .custom(colores)
            .w_full()
            // El botón mide 32 px; con nombre y email en dos líneas el hover quedaba más bajo
            // que el contenido.
            .h_auto()
            .py_1p5()
            .child(
                h_flex()
                    .w_full()
                    .gap_2()
                    .child(
                        v_flex()
                            .flex_1()
                            .min_w_0()
                            .items_start()
                            .child(
                                div()
                                    .text_sm()
                                    .truncate()
                                    .child(self.usuario.nombre.clone()),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .truncate()
                                    .text_color(cx.theme().sidebar_foreground.opacity(0.7))
                                    .child(self.usuario.email.clone()),
                            ),
                    )
                    .child(Icon::new(IconName::ChevronsUpDown).small()),
            )
            .dropdown_menu_with_anchor(Anchor::BottomLeft, move |menu, _, _| {
                let opcion = |etiqueta: &'static str, icono: IconName, seccion: Seccion| {
                    let espacio = espacio.clone();
                    PopupMenuItem::new(etiqueta)
                        .icon(icono)
                        .on_click(move |_, _, cx| {
                            espacio.update(cx, |e, cx| e.ir(seccion, cx)).ok();
                        })
                };
                let espacio = espacio.clone();
                menu.min_w(px(200.))
                    .item(opcion("Perfil", IconName::User, Seccion::Perfil))
                    .item(opcion(
                        "Configuración",
                        IconName::Settings,
                        Seccion::Configuracion,
                    ))
                    .separator()
                    .item(
                        PopupMenuItem::new("Cerrar sesión")
                            .icon(IconName::LogOut)
                            .on_click(move |_, window, cx| {
                                espacio.update(cx, |e, cx| e.cerrar_sesion(window, cx)).ok();
                            }),
                    )
            })
    }

    /// «Sin conexión» o cambios por enviar; al pulsar, intenta sincronizar.
    fn indicador_conexion(&self, cx: &mut Context<Self>) -> Option<impl IntoElement> {
        let pendientes = match self.pendientes {
            0 => String::new(),
            1 => " · 1 cambio pendiente".into(),
            n => format!(" · {n} cambios pendientes"),
        };
        let (icono, texto, ayuda) = if self.sin_conexion {
            (
                IconName::CloudOff,
                format!("Sin conexión{pendientes}"),
                "Trabajas con la copia local. Las tareas, notas y carpetas personales se \
                 guardan y se enviarán al volver la conexión.",
            )
        } else if self.pendientes > 0 {
            (
                IconName::CloudUpload,
                format!("Sincronizar{pendientes}"),
                "Enviar ahora los cambios hechos sin conexión",
            )
        } else {
            return None;
        };
        Some(
            button::Button::new("estado-conexion")
                .ghost()
                .small()
                .icon(icono)
                .label(texto)
                .loading(self.sincronizando)
                .tooltip(ayuda)
                .on_click(cx.listener(|e, _, w, cx| e.sincronizar(true, w, cx))),
        )
    }

    /// Equivale al `Navbar` de la web: búsqueda (paleta) y campana, alineadas a la derecha.
    fn barra_superior(&self, window: &Window, cx: &mut Context<Self>) -> impl IntoElement {
        let no_leidas = self.no_leidas;
        TitleBar::new()
            .child(
                button::Button::new("atras")
                    .ghost()
                    .small()
                    .icon(IconName::ArrowLeft)
                    .tooltip_with_action("Atrás", &Atras, Some(CONTEXTO))
                    .disabled(!self.puede_ir_atras(cx))
                    .on_click(cx.listener(|e, _, _, cx| e.atras(cx))),
            )
            .child(
                h_flex()
                    .flex_1()
                    .justify_end()
                    .gap_1()
                    .pr_2()
                    .children(self.indicador_conexion(cx))
                    .child(
                        button::Button::new("abrir-paleta")
                            .ghost()
                            .small()
                            .icon(IconName::Search)
                            .label("Ir a…")
                            .when_some(
                                Kbd::binding_for_action_in(&AbrirPaleta, &self.foco, window),
                                |b, kbd| b.child(kbd),
                            )
                            .on_click(cx.listener(|e, _, w, cx| e.abrir_paleta(w, cx))),
                    )
                    .child(
                        button::Button::new("ir-notificaciones")
                            .ghost()
                            .small()
                            .icon(IconName::Bell)
                            .tooltip("Notificaciones")
                            .when(no_leidas > 0, |b| {
                                b.child(Badge::new().count(no_leidas).child(div()))
                            })
                            .on_click(cx.listener(|e, _, _, cx| e.ir(Seccion::Notificaciones, cx))),
                    ),
            )
    }
}
