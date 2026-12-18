//! Escritorio Linux (pensado para GNOME): instancia única y enlaces `cosmoflow://` por D-Bus,
//! lanzador `.desktop` propio, proveedor de búsqueda de GNOME e insignia en el dock.
//!
//! GPUI no entrega `cosmoflow://` en Linux (`on_open_urls` nunca se llama): el sistema lanza
//! `cosmoflow <url>`; si ya hay una ventana, el proceso nuevo se la pasa por D-Bus y termina.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use gpui_kit::*;
use zbus::fdo::{RequestNameFlags, RequestNameReply};
use zbus::{Connection, Variant};

use crate::api::Api;
use crate::modelos::{Nota, Pagina, Tarea};
use crate::sistema::Enlace;

const ID: &str = "com.cosmoflow.desktop";
const RUTA: &str = "/com/cosmoflow/desktop";
const RUTA_BUSQUEDA: &str = "/com/cosmoflow/desktop/SearchProvider";
const INTERFAZ: &str = "com.cosmoflow.Desktop1";

/// Conexión de la instancia principal y enlaces que le llegan de otros procesos.
pub struct Servicio {
    conexion: Connection,
    tx: async_channel::Sender<String>,
    rx: async_channel::Receiver<String>,
}

struct Bus(Connection);
impl Global for Bus {}

struct Escritorio(async_channel::Sender<String>);

#[zbus::interface(name = "com.cosmoflow.Desktop1")]
impl Escritorio {
    /// Trae la ventana al frente y abre `url` (vacía: solo activar).
    fn abrir(&self, url: String) {
        self.0.try_send(url).ok();
    }
}

/// Reclama el nombre en el bus de sesión. Si otra instancia ya lo tiene, le entrega `enlace`
/// y termina el proceso. Sin bus de sesión devuelve `None` y la app sigue sin estas funciones.
pub fn iniciar(enlace: Option<&str>) -> Option<Servicio> {
    futures_executor::block_on(async {
        let conexion = Connection::session().await.ok()?;
        let (tx, rx) = async_channel::unbounded();
        conexion
            .object_server()
            .at(RUTA, Escritorio(tx.clone()))
            .await
            .ok()?;
        match conexion
            .request_name_with_flags(ID, RequestNameFlags::DO_NOT_QUEUE)
            .await
        {
            Ok(RequestNameReply::PrimaryOwner | RequestNameReply::AlreadyOwner) => {
                Some(Servicio { conexion, tx, rx })
            }
            Err(zbus::Error::NameTaken) => {
                conexion
                    .call_method(
                        Some(ID),
                        RUTA,
                        Some(INTERFAZ),
                        "Abrir",
                        &(enlace.unwrap_or("")),
                    )
                    .await
                    .ok();
                std::process::exit(0);
            }
            _ => None,
        }
    })
}

/// Atiende los enlaces que lleguen y publica el proveedor de búsqueda de GNOME.
pub fn conectar(servicio: Servicio, cx: &mut App) {
    let Servicio { conexion, tx, rx } = servicio;
    let buscador = Buscador {
        api: crate::api(cx),
        enlaces: tx.clone(),
        titulos: Mutex::default(),
    };
    let portal = conexion.clone();
    cx.background_spawn(async move {
        portal
            .object_server()
            .at(RUTA_BUSQUEDA, buscador)
            .await
            .ok();
        if let Err(e) = atajo_global(portal, tx).await {
            eprintln!("Atajo global no disponible: {e}");
        }
    })
    .detach();
    cx.set_global(Bus(conexion));
    cx.spawn(async move |cx| {
        while let Ok(url) = rx.recv().await {
            cx.update(|cx| super::abrir_enlace(&url, cx));
        }
    })
    .detach();
    std::thread::spawn(integrar);
}

/// Atajo del sistema (portal `GlobalShortcuts`, GNOME 48+) que abre la tarea rápida aunque
/// Cosmoflow no tenga el foco. GNOME pide confirmarlo la primera vez y deja cambiarlo en
/// Configuración → Aplicaciones → Cosmoflow.
async fn atajo_global(
    conexion: zbus::Connection,
    enlaces: async_channel::Sender<String>,
) -> ashpd::Result<()> {
    use ashpd::desktop::global_shortcuts::{GlobalShortcuts, NewShortcut};
    use futures_util::StreamExt as _;

    // Una app sin sandbox debe identificarse antes de su primera llamada a un portal.
    ashpd::register_host_app_with_connection(conexion.clone(), ID.try_into()?).await?;
    let portal = GlobalShortcuts::with_connection(conexion).await?;
    let sesion = portal.create_session(Default::default()).await?;
    let atajo = NewShortcut::new(ATAJO_TAREA_RAPIDA, "Crear una tarea rápida")
        .preferred_trigger("CTRL+ALT+N");
    portal
        .bind_shortcuts(&sesion, &[atajo], None, Default::default())
        .await?
        .response()?;
    let mut activados = portal.receive_activated().await?;
    while let Some(activado) = activados.next().await {
        if activado.shortcut_id() == ATAJO_TAREA_RAPIDA {
            enlaces.send(Enlace::TareaRapida.url()).await.ok();
        }
    }
    // La sesión vive mientras se escuchan sus atajos.
    drop(sesion);
    Ok(())
}

const ATAJO_TAREA_RAPIDA: &str = "tarea-rapida";

/// Contador del icono en Ubuntu Dock / Dash to Dock (API `LauncherEntry` de Unity).
pub fn insignia(no_leidas: usize, cx: &App) {
    let Some(Bus(conexion)) = cx.try_global::<Bus>() else {
        return;
    };
    let conexion = conexion.clone();
    cx.background_spawn(async move {
        let propiedades = HashMap::from([
            ("count", Variant::from(no_leidas as i64)),
            ("count-visible", Variant::from(no_leidas > 0)),
        ]);
        conexion
            .emit_signal(
                None::<&str>,
                RUTA,
                "com.canonical.Unity.LauncherEntry",
                "Update",
                &(format!("application://{ID}.desktop"), propiedades),
            )
            .await
            .ok();
    })
    .detach();
}

/// Tareas y notas personales para la búsqueda de GNOME (`org.gnome.Shell.SearchProvider2`).
struct Buscador {
    api: Arc<Api>,
    enlaces: async_channel::Sender<String>,
    /// Títulos de los últimos resultados, para `GetResultMetas`.
    titulos: Mutex<HashMap<String, String>>,
}

const MAX_RESULTADOS: usize = 5;

impl Buscador {
    async fn buscar(&self, terminos: Vec<String>) -> Vec<String> {
        let texto = terminos.join(" ");
        if texto.trim().chars().count() < 2 {
            return Vec::new();
        }
        let api = self.api.clone();
        let (tx, rx) = async_channel::bounded(1);
        // HTTP bloqueante fuera del ejecutor de zbus, para no frenar otras llamadas al bus.
        std::thread::spawn(move || tx.send_blocking(consultar(&api, &texto)));
        let resultados = rx.recv().await.unwrap_or_default();
        let mut titulos = self.titulos.lock().unwrap_or_else(|e| e.into_inner());
        resultados
            .into_iter()
            .map(|(id, titulo)| {
                titulos.insert(id.clone(), titulo);
                id
            })
            .collect()
    }
}

/// `(id, título)` con ids `tarea:<n>` y `nota:<n>`. Sin sesión o sin red, nada.
// shortcut: solo tareas y notas personales, como sus vistas; añadir las asignadas si se echan en falta.
fn consultar(api: &Api, texto: &str) -> Vec<(String, String)> {
    let q = crate::api::codificar(texto);
    let tareas = api
        .get::<Pagina<Tarea>>(&format!("/tareas?limite={MAX_RESULTADOS}&busqueda={q}"))
        .map(|p| p.datos)
        .unwrap_or_default();
    let notas = api
        .get::<Pagina<Nota>>(&format!("/notas?limite={MAX_RESULTADOS}&busqueda={q}"))
        .map(|p| p.datos)
        .unwrap_or_default();
    tareas
        .into_iter()
        .map(|t| (format!("tarea:{}", t.id), t.titulo))
        .chain(
            notas
                .into_iter()
                .map(|n| (format!("nota:{}", n.id), n.titulo)),
        )
        .collect()
}

fn enlace_de_resultado(id: &str) -> Option<Enlace> {
    match id.split_once(':')? {
        ("tarea", n) => Some(Enlace::Tarea(n.parse().ok()?)),
        ("nota", n) => Some(Enlace::Nota(n.parse().ok()?)),
        _ => None,
    }
}

#[zbus::interface(name = "org.gnome.Shell.SearchProvider2")]
impl Buscador {
    async fn get_initial_result_set(&self, terms: Vec<String>) -> Vec<String> {
        self.buscar(terms).await
    }

    async fn get_subsearch_result_set(
        &self,
        _previous_results: Vec<String>,
        terms: Vec<String>,
    ) -> Vec<String> {
        self.buscar(terms).await
    }

    fn get_result_metas(&self, ids: Vec<String>) -> Vec<HashMap<String, Variant<'static>>> {
        let titulos = self.titulos.lock().unwrap_or_else(|e| e.into_inner());
        ids.into_iter()
            .filter_map(|id| {
                let titulo = titulos.get(&id)?.clone();
                let (tipo, icono) = match enlace_de_resultado(&id)? {
                    Enlace::Nota(_) => ("Nota", "text-x-generic-symbolic"),
                    _ => ("Tarea", "object-select-symbolic"),
                };
                Some(HashMap::from([
                    ("id".to_string(), Variant::from(id)),
                    ("name".to_string(), Variant::from(titulo)),
                    ("description".to_string(), Variant::from(tipo)),
                    ("gicon".to_string(), Variant::from(icono)),
                ]))
            })
            .collect()
    }

    fn activate_result(&self, identifier: String, _terms: Vec<String>, _timestamp: u32) {
        if let Some(enlace) = enlace_de_resultado(&identifier) {
            self.enlaces.try_send(enlace.url()).ok();
        }
    }

    fn launch_search(&self, _terms: Vec<String>, _timestamp: u32) {
        self.enlaces.try_send(String::new()).ok();
    }
}

/// Solo en la AppImage: instala el lanzador (con `cosmoflow://` y la acción «Nueva tarea»),
/// el icono y el proveedor de búsqueda. Se rehace si cambia la ruta de la AppImage.
fn integrar() {
    let (Ok(appimage), Some(datos)) = (std::env::var("APPIMAGE"), dir_datos_usuario()) else {
        return;
    };
    // Sin este icono (nombrado como el `app_id`), GNOME muestra el genérico en el dock y la ventana.
    escribir_si_cambia(
        &datos.join(format!("icons/hicolor/512x512/apps/{ID}.png")),
        include_bytes!("../../icons/icon.png"),
    );
    let aplicaciones = datos.join("applications");
    let lanzador = format!("{ID}.desktop");
    if escribir_si_cambia(
        &aplicaciones.join(&lanzador),
        entrada_desktop(&appimage).as_bytes(),
    ) {
        let ejecutar =
            |cmd: &str, args: &[&str]| std::process::Command::new(cmd).args(args).status();
        ejecutar(
            "update-desktop-database",
            &["-q", &aplicaciones.to_string_lossy()],
        )
        .ok();
        ejecutar(
            "xdg-mime",
            &["default", &lanzador, "x-scheme-handler/cosmoflow"],
        )
        .ok();
    }
    if let Some(dir) = dir_proveedores_busqueda() {
        escribir_si_cambia(
            &dir.join(format!("{ID}.search-provider.ini")),
            format!(
                "[Shell Search Provider]\nDesktopId={ID}.desktop\nBusName={ID}\n\
                 ObjectPath={RUTA_BUSQUEDA}\nVersion=2\nAutoStart=false\n"
            )
            .as_bytes(),
        );
    }
}

fn entrada_desktop(appimage: &str) -> String {
    let exec = format!("\"{}\"", appimage.replace('"', "\\\""));
    format!(
        "[Desktop Entry]\nType=Application\nName=Cosmoflow\n\
         Comment=Tareas, notas y recordatorios\nExec={exec} %u\nIcon={ID}\nTerminal=false\n\
         Categories=Office;ProjectManagement;\nMimeType=x-scheme-handler/cosmoflow;\n\
         StartupWMClass={ID}\nStartupNotify=true\nX-GNOME-UsesNotifications=true\n\
         Actions=nueva-tarea;\n\n\
         [Desktop Action nueva-tarea]\nName=Nueva tarea\nExec={exec} cosmoflow://tarea/nueva\n"
    )
}

fn dir_datos_usuario() -> Option<PathBuf> {
    std::env::var_os("XDG_DATA_HOME")
        .filter(|d| !d.is_empty())
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
}

/// GNOME Shell solo lee proveedores de los directorios de datos *del sistema* (`XDG_DATA_DIRS`),
/// no de `~/.local/share`; se usa el primero que esté dentro del `HOME` (p. ej. el de Flatpak).
// shortcut: sin un directorio así (sin Flatpak) no hay búsqueda; empaquetar .deb si hace falta.
fn dir_proveedores_busqueda() -> Option<PathBuf> {
    let home = PathBuf::from(std::env::var_os("HOME")?);
    std::env::var("XDG_DATA_DIRS")
        .ok()?
        .split(':')
        .map(PathBuf::from)
        .find(|d| d.starts_with(&home) && d.is_dir())
        .map(|d| d.join("gnome-shell/search-providers"))
}

/// Escribe `contenido` en `ruta` si difiere de lo que hay; devuelve si escribió.
fn escribir_si_cambia(ruta: &Path, contenido: &[u8]) -> bool {
    if std::fs::read(ruta).is_ok_and(|actual| actual == contenido) {
        return false;
    }
    ruta.parent()
        .is_some_and(|d| std::fs::create_dir_all(d).is_ok())
        && std::fs::write(ruta, contenido).is_ok()
}

#[cfg(test)]
mod tests {
    use super::{enlace_de_resultado, entrada_desktop};
    use crate::sistema::Enlace;

    #[test]
    fn los_resultados_se_traducen_a_enlaces() {
        assert_eq!(enlace_de_resultado("tarea:3"), Some(Enlace::Tarea(3)));
        assert_eq!(enlace_de_resultado("nota:9"), Some(Enlace::Nota(9)));
        assert_eq!(enlace_de_resultado("otra:1"), None);
    }

    #[test]
    fn el_lanzador_acepta_enlaces_y_cita_la_ruta() {
        let d = entrada_desktop("/home/a b/Cosmoflow.AppImage");
        assert!(d.contains("Exec=\"/home/a b/Cosmoflow.AppImage\" %u\n"));
        assert!(d.contains("MimeType=x-scheme-handler/cosmoflow;"));
        assert!(d.contains("StartupWMClass=com.cosmoflow.desktop\n"));
    }
}
