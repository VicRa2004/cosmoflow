//! Tiempo real: escucha `GET /api/eventos` (SSE), como `useEventosEnVivo` de la web. Cada aviso
//! solo dice qué recurso cambió; las vistas ya creadas lo vuelven a pedir sin spinner ni perder
//! lo que la persona tiene a medias (se suscriben con `al_cambiar`).

use std::io::Read as _;
use std::sync::Arc;
use std::sync::mpsc::{self, RecvTimeoutError, TryRecvError};
use std::time::Duration;

use gpui_kit::*;
use ureq::Agent;

const REINTENTO: Duration = Duration::from_secs(5);
/// El servidor manda un latido cada 25 s: sin nada en este tiempo, la conexión está muerta.
const SIN_DATOS: Duration = Duration::from_secs(60);
/// Los avisos que lleguen dentro de esta ventana se recargan una sola vez.
const AGRUPAR: Duration = Duration::from_millis(300);
/// Tope de una línea del stream; las nuestras son de decenas de bytes.
const MAX_LINEA: usize = 64 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Recurso {
    Tareas,
    Notificaciones,
    Notas,
    Recordatorios,
}

impl Recurso {
    const TODOS: [Self; 4] = [
        Self::Tareas,
        Self::Notificaciones,
        Self::Notas,
        Self::Recordatorios,
    ];

    fn leer(nombre: &str) -> Option<Self> {
        match nombre {
            "tareas" => Some(Self::Tareas),
            "notificaciones" => Some(Self::Notificaciones),
            "notas" => Some(Self::Notas),
            "recordatorios" => Some(Self::Recordatorios),
            _ => None,
        }
    }
}

/// Lector incremental de SSE: aguanta bloques partidos entre lecturas, `\r\n` y comentarios.
#[derive(Default)]
struct LectorSse {
    linea: Vec<u8>,
    evento: String,
    datos: String,
}

impl LectorSse {
    /// Recursos de los eventos `cambio` que se completan con estos bytes.
    fn alimentar(&mut self, bytes: &[u8]) -> Vec<Recurso> {
        let mut cambios = vec![];
        for &b in bytes {
            if b != b'\n' {
                if self.linea.len() < MAX_LINEA {
                    self.linea.push(b);
                }
                continue;
            }
            let linea = std::mem::take(&mut self.linea);
            let linea = String::from_utf8_lossy(&linea);
            let linea = linea.strip_suffix('\r').unwrap_or(&linea);
            if linea.is_empty() {
                if self.evento == "cambio" {
                    cambios.extend(recurso_de(&self.datos));
                }
                self.evento.clear();
                self.datos.clear();
                continue;
            }
            // Un comentario (`: latido`) tiene el campo vacío y se ignora.
            let (campo, valor) = linea.split_once(':').unwrap_or((linea, ""));
            let valor = valor.strip_prefix(' ').unwrap_or(valor);
            match campo {
                "event" => self.evento = valor.to_string(),
                "data" => self.datos = valor.to_string(),
                _ => {}
            }
        }
        cambios
    }
}

fn recurso_de(datos: &str) -> Option<Recurso> {
    let v: serde_json::Value = serde_json::from_str(datos).ok()?;
    Recurso::leer(v.get("recurso")?.as_str()?)
}

/// Emisor de los cambios a las vistas suscritas.
struct Cambios;
impl EventEmitter<Recurso> for Cambios {}

struct BusCambios(Entity<Cambios>);
impl Global for BusCambios {}

fn bus(cx: &mut App) -> Entity<Cambios> {
    if let Some(bus) = cx.try_global::<BusCambios>() {
        return bus.0.clone();
    }
    let bus = cx.new(|_| Cambios);
    cx.set_global(BusCambios(bus.clone()));
    bus
}

/// Llama a `accion` en la vista cada vez que cambie `recurso` en el servidor.
pub fn al_cambiar<V: 'static>(
    recurso: Recurso,
    window: &mut Window,
    cx: &mut Context<V>,
    accion: fn(&mut V, &mut Window, &mut Context<V>),
) -> Subscription {
    let bus = bus(cx);
    cx.subscribe_in(&bus, window, move |vista, _, cambiado, window, cx| {
        if *cambiado == recurso {
            accion(vista, window, cx);
        }
    })
}

/// La conexión en curso. Al soltarla se cortan el socket y el hilo, sin esperar a nada.
pub struct Escucha {
    agente: Option<Agent>,
    /// Al soltarse despierta al hilo si está esperando para reintentar.
    _parar: mpsc::Sender<()>,
    _reparto: Task<()>,
}

impl Drop for Escucha {
    fn drop(&mut self) {
        if let Some(agente) = self.agente.take() {
            agente.shutdown();
        }
    }
}

/// Abre la conexión y reparte los avisos mientras viva lo devuelto.
pub fn escuchar(window: &mut Window, cx: &mut App) -> Escucha {
    let agente: Agent = Agent::config_builder()
        .http_status_as_error(false)
        .timeout_connect(Some(Duration::from_secs(15)))
        .timeout_recv_response(Some(Duration::from_secs(15)))
        .timeout_per_read(Some(SIN_DATOS))
        .build()
        .into();
    let (avisar, avisos) = async_channel::unbounded();
    let (parar, detener) = mpsc::channel();
    let api = crate::api(cx);
    let agente_hilo = agente.clone();
    // Hilo propio: la lectura bloquea mientras dure la sesión.
    let hilo = std::thread::Builder::new()
        .name("tiempo-real".into())
        .spawn(move || leer(api, agente_hilo, avisar, detener));
    if let Err(e) = hilo {
        eprintln!("No se pudo iniciar el tiempo real: {e}");
    }
    let reparto = window.spawn(cx, async move |cx| {
        while let Ok(primero) = avisos.recv().await {
            cx.background_executor().timer(AGRUPAR).await;
            let mut cambiados = vec![primero];
            while let Ok(otro) = avisos.try_recv() {
                cambiados.push(otro);
            }
            let ok = cx.update(|_, cx| {
                let bus = bus(cx);
                for r in Recurso::TODOS {
                    if cambiados.contains(&r) {
                        bus.update(cx, |_, cx| cx.emit(r));
                    }
                }
            });
            if ok.is_err() {
                break;
            }
        }
    });
    Escucha {
        agente: Some(agente),
        _parar: parar,
        _reparto: reparto,
    }
}

fn leer(
    api: Arc<crate::api::Api>,
    agente: Agent,
    avisar: async_channel::Sender<Recurso>,
    detener: mpsc::Receiver<()>,
) {
    let detenido = || matches!(detener.try_recv(), Err(TryRecvError::Disconnected));
    while !detenido() {
        if let Ok(mut flujo) = api.abrir_eventos(&agente) {
            // Lo que cambió mientras no había conexión.
            for r in Recurso::TODOS {
                let _ = avisar.send_blocking(r);
            }
            let mut lector = LectorSse::default();
            let mut bytes = [0; 4096];
            loop {
                match flujo.read(&mut bytes) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        for r in lector.alimentar(&bytes[..n]) {
                            let _ = avisar.send_blocking(r);
                        }
                    }
                }
            }
        }
        if detener.recv_timeout(REINTENTO) != Err(RecvTimeoutError::Timeout) {
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{LectorSse, Recurso};

    #[test]
    fn lee_los_cambios_e_ignora_latidos_y_lo_desconocido() {
        let mut l = LectorSse::default();
        let texto = ": latido\n\nevent: cambio\ndata: {\"recurso\":\"tareas\"}\n\n\
            event: otro\ndata: {\"recurso\":\"notas\"}\n\n\
            event: cambio\ndata: {\"recurso\":\"tags\"}\n\n\
            event: cambio\ndata: no es json\n\n\
            data: {\"recurso\":\"notas\"}\n\n";
        assert_eq!(l.alimentar(texto.as_bytes()), [Recurso::Tareas]);
    }

    #[test]
    fn aguanta_bloques_partidos_y_saltos_de_windows() {
        let mut l = LectorSse::default();
        let texto = b"event:cambio\r\ndata:{\"recurso\":\"recordatorios\"}\r\n\r\n";
        let mut leidos = vec![];
        for b in texto {
            leidos.extend(l.alimentar(std::slice::from_ref(b)));
        }
        assert_eq!(leidos, [Recurso::Recordatorios]);
    }
}
