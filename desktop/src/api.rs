//! Cliente HTTP del backend. Bloqueante a propósito: se llama siempre desde
//! `cx.background_spawn`, nunca desde el hilo de la UI.
//!
//! Sesión igual que en móvil (`X-Client-Platform: mobile`): el backend devuelve el
//! refresh token en el cuerpo; se guarda en el llavero del sistema y el access token
//! vive solo en memoria.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::Value;
use ureq::Agent;
use ureq::unversioned::multipart::{Form, Part};

use crate::modelos::Usuario;
use crate::offline::{self, Tipo};

const URL_POR_DEFECTO: &str = "https://cosmoflow.saasil.mx/api";
// Tope defensivo holgado; los archivos de tareas usan ADJUNTO_MAX_MB configurable en backend.
const TOPE_ARCHIVO_BYTES: u64 = 100 * 1024 * 1024;
/// Los artefactos de release llegan a 150 MB: con subida lenta, cinco minutos no bastan.
const TIMEOUT_ARCHIVO_GRANDE: Duration = Duration::from_secs(30 * 60);

#[derive(Debug, Clone)]
pub struct ErrorApi {
    pub estado: Option<u16>,
    pub mensaje: String,
}

impl std::fmt::Display for ErrorApi {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.mensaje)
    }
}

pub type Resultado<T> = Result<T, ErrorApi>;

pub enum Login {
    Sesion(Usuario),
    DosPasos(String),
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RespuestaSesion {
    access_token: String,
    refresh_token: Option<String>,
    usuario: Usuario,
}

pub struct Api {
    base: String,
    agente: Agent,
    agente_archivos: Agent,
    access_token: Mutex<Option<String>>,
    usuario: Mutex<Option<Usuario>>,
    /// Serializa las renovaciones: con varios 401 a la vez solo uno llama a `/auth/refresh`.
    renovando: Mutex<()>,
    /// Copia local y cola de cambios sin conexión (`offline.rs`).
    offline: Mutex<offline::Estado>,
    /// El último intento no llegó al servidor.
    sin_conexion: AtomicBool,
    sincronizando: Mutex<()>,
}

impl Api {
    pub fn new() -> Arc<Self> {
        let base = std::env::var("COSMOFLOW_API_URL").unwrap_or_else(|_| URL_POR_DEFECTO.into());
        let agente = Agent::config_builder()
            .http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(15)))
            .build()
            .into();
        let agente_archivos = Agent::config_builder()
            .http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(5 * 60)))
            .timeout_connect(Some(Duration::from_secs(15)))
            .build()
            .into();
        Arc::new(Self {
            base: base.trim_end_matches('/').into(),
            agente,
            agente_archivos,
            access_token: Mutex::new(None),
            usuario: Mutex::new(None),
            renovando: Mutex::new(()),
            offline: Mutex::new(offline::Estado::cargar()),
            sin_conexion: AtomicBool::new(false),
            sincronizando: Mutex::new(()),
        })
    }

    /// URL de la web (sin `/api`) para abrir en el navegador lo que aún no es nativo.
    pub fn url_web(&self) -> String {
        self.base.trim_end_matches("/api").into()
    }

    /// Resuelve una ruta relativa al servidor (ej. `/api/avatares/1`) a URL absoluta.
    pub fn url_recurso(&self, ruta: &str) -> String {
        if ruta.starts_with("http://") || ruta.starts_with("https://") {
            ruta.to_string()
        } else {
            format!("{}{}", self.url_web(), ruta)
        }
    }

    /// Último usuario autenticado en la sesión actual.
    pub fn usuario(&self) -> Option<Usuario> {
        self.usuario.lock().unwrap().clone()
    }

    pub fn get<T: DeserializeOwned>(&self, ruta: &str) -> Resultado<T> {
        decodificar(self.leer(ruta)?)
    }

    pub fn post<T: DeserializeOwned>(&self, ruta: &str, cuerpo: Value) -> Resultado<T> {
        decodificar(self.mutar("POST", ruta, Some(cuerpo))?)
    }

    pub fn put<T: DeserializeOwned>(&self, ruta: &str, cuerpo: Value) -> Resultado<T> {
        decodificar(self.mutar("PUT", ruta, Some(cuerpo))?)
    }

    pub fn delete(&self, ruta: &str) -> Resultado<()> {
        self.mutar("DELETE", ruta, None).map(|_| ())
    }

    pub fn post_vacio(&self, ruta: &str) -> Resultado<()> {
        self.mutar("POST", ruta, None).map(|_| ())
    }

    /// Abre el stream SSE de `/eventos` con el agente de `eventos.rs` (sin tope de duración).
    pub fn abrir_eventos(&self, agente: &Agent) -> Resultado<ureq::BodyReader<'static>> {
        let abrir = |token: &Option<String>| {
            let mut solicitud = agente
                .get(format!("{}/eventos", self.base))
                .header("X-Client-Platform", "mobile")
                .header("Accept", "text/event-stream");
            if let Some(token) = token {
                solicitud = solicitud.header("Authorization", format!("Bearer {token}"));
            }
            let respuesta = solicitud.call().map_err(error_transporte)?;
            if respuesta.status().as_u16() >= 400 {
                return Err(error_respuesta(respuesta));
            }
            Ok(respuesta.into_body().into_reader())
        };
        let token_usado = self.access_token.lock().unwrap().clone();
        match abrir(&token_usado) {
            Err(e) if e.estado == Some(401) => {
                self.renovar_si_sigue(&token_usado)?;
                let token = self.access_token.lock().unwrap().clone();
                abrir(&token)
            }
            r => r,
        }
    }

    /// Sube un archivo como multipart; el backend valida nombre, tipo y tamaño por contenido.
    pub fn subir_archivo<T: DeserializeOwned>(
        &self,
        ruta: &str,
        archivo: &std::path::Path,
    ) -> Resultado<T> {
        let token_usado = self.access_token.lock().unwrap().clone();
        match self.enviar_archivo(ruta, archivo) {
            Err(e) if e.estado == Some(401) => {
                self.renovar_si_sigue(&token_usado)?;
                decodificar(self.enviar_archivo(ruta, archivo)?)
            }
            r => decodificar(r?),
        }
    }

    /// Como `subir_archivo`, con `PUT`: sustituye la foto que hubiera.
    pub fn reemplazar_archivo<T: DeserializeOwned>(
        &self,
        ruta: &str,
        archivo: &std::path::Path,
    ) -> Resultado<T> {
        let enviar = || {
            let url = format!("{}{}", self.base, ruta);
            let formulario = Form::new().file("archivo", archivo).map_err(error_local)?;
            let mut solicitud = self
                .agente_archivos
                .put(&url)
                .header("X-Client-Platform", "mobile")
                .header("Accept", "application/json");
            if let Some(token) = self.access_token.lock().unwrap().clone() {
                solicitud = solicitud.header("Authorization", format!("Bearer {token}"));
            }
            respuesta_json(solicitud.send(formulario).map_err(error_transporte)?)
        };
        let token_usado = self.access_token.lock().unwrap().clone();
        match enviar() {
            Err(e) if e.estado == Some(401) => {
                if *self.access_token.lock().unwrap() == token_usado {
                    self.renovar()?;
                }
                decodificar(enviar()?)
            }
            r => decodificar(r?),
        }
    }

    /// Descarga un archivo privado de una tarea, enviando Bearer y renovándolo ante 401.
    pub fn descargar_archivo(&self, ruta: &str) -> Resultado<Vec<u8>> {
        let token_usado = self.access_token.lock().unwrap().clone();
        match self.enviar_bytes(ruta) {
            Err(e) if e.estado == Some(401) => {
                self.renovar_si_sigue(&token_usado)?;
                self.enviar_bytes(ruta)
            }
            r => r,
        }
    }

    /// `GET` que ni se guarda ni se sirve desde la copia sin conexión.
    pub fn get_sin_cache<T: DeserializeOwned>(&self, ruta: &str) -> Resultado<T> {
        decodificar(self.pedir("GET", ruta, None)?)
    }

    /// Como `subir_archivo`, para archivos grandes: lee del disco según envía, suma en
    /// `enviados` lo ya leído y espera más.
    pub fn subir_grande<T: DeserializeOwned>(
        &self,
        ruta: &str,
        archivo: &std::path::Path,
        enviados: &Arc<AtomicU64>,
    ) -> Resultado<T> {
        let token_usado = self.access_token.lock().unwrap().clone();
        match self.enviar_grande(ruta, archivo, enviados.clone()) {
            Err(e) if e.estado == Some(401) => {
                if *self.access_token.lock().unwrap() == token_usado {
                    self.renovar()?;
                }
                decodificar(self.enviar_grande(ruta, archivo, enviados.clone())?)
            }
            r => decodificar(r?),
        }
    }

    fn enviar_grande(
        &self,
        ruta: &str,
        archivo: &std::path::Path,
        enviados: Arc<AtomicU64>,
    ) -> Resultado<Value> {
        let url = format!("{}{}", self.base, ruta);
        let token = self.access_token.lock().unwrap().clone();
        let fichero = std::fs::File::open(archivo).map_err(error_local)?;
        let nombre = archivo
            .file_name()
            .map(|n| n.to_string_lossy().replace(['"', '\r', '\n'], "_"))
            .unwrap_or_default();
        enviados.store(0, Ordering::Relaxed);
        let lector = Contador(fichero, enviados);
        let formulario = Form::new().part("archivo", Part::owned_reader(lector).file_name(&nombre));
        let mut solicitud = self
            .agente_archivos
            .post(&url)
            .config()
            .timeout_global(Some(TIMEOUT_ARCHIVO_GRANDE))
            .build()
            .header("X-Client-Platform", "mobile")
            .header("Accept", "application/json");
        if let Some(token) = token {
            solicitud = solicitud.header("Authorization", format!("Bearer {token}"));
        }
        respuesta_json(solicitud.send(formulario).map_err(error_transporte)?)
    }

    /// Descarga directa a disco, sin tope de tamaño. Escribe en un temporal junto al destino y
    /// lo renombra al terminar: nunca queda un archivo a medias con el nombre final.
    pub fn descargar_a_disco(&self, ruta: &str, destino: &std::path::Path) -> Resultado<()> {
        let token_usado = self.access_token.lock().unwrap().clone();
        match self.enviar_a_disco(ruta, destino) {
            Err(e) if e.estado == Some(401) => {
                if *self.access_token.lock().unwrap() == token_usado {
                    self.renovar()?;
                }
                self.enviar_a_disco(ruta, destino)
            }
            r => r,
        }
    }

    fn enviar_a_disco(&self, ruta: &str, destino: &std::path::Path) -> Resultado<()> {
        let url = format!("{}{}", self.base, ruta);
        let token = self.access_token.lock().unwrap().clone();
        let mut solicitud = self
            .agente_archivos
            .get(&url)
            .config()
            .timeout_global(Some(TIMEOUT_ARCHIVO_GRANDE))
            .build()
            .header("X-Client-Platform", "mobile")
            .header("Accept", "application/octet-stream");
        if let Some(token) = token {
            solicitud = solicitud.header("Authorization", format!("Bearer {token}"));
        }
        let mut respuesta = solicitud.call().map_err(error_transporte)?;
        if respuesta.status().as_u16() >= 400 {
            return Err(error_respuesta(respuesta));
        }
        escribir_atomico(&mut respuesta.body_mut().as_reader(), destino).map_err(error_local)
    }

    pub fn put_vacio(&self, ruta: &str) -> Resultado<()> {
        self.mutar("PUT", ruta, None).map(|_| ())
    }

    fn estado(&self) -> MutexGuard<'_, offline::Estado> {
        self.offline.lock().unwrap()
    }

    /// `true` si la última petición no llegó al servidor.
    pub fn sin_conexion(&self) -> bool {
        self.sin_conexion.load(Ordering::Relaxed)
    }

    /// Cambios hechos sin conexión que faltan por enviar.
    pub fn pendientes(&self) -> usize {
        self.estado().cola.len()
    }

    /// `GET` con red guarda la respuesta; sin red sirve la guardada. Con cambios en cola,
    /// se pintan encima en ambos casos.
    fn leer(&self, ruta: &str) -> Resultado<Value> {
        match self.pedir("GET", ruta, None) {
            Ok(v) => {
                let mut estado = self.estado();
                if estado.guardar_respuesta(ruta, &v) {
                    estado.guardar();
                }
                Ok(if estado.cola.is_empty() {
                    v
                } else {
                    estado.aplicar_cola(ruta, v)
                })
            }
            Err(e) if e.estado.is_none() => self.estado().leer(ruta).ok_or(e),
            Err(e) => Err(e),
        }
    }

    /// Escrituras: sin red, las de tareas, notas y carpetas personales van a la cola.
    fn mutar(&self, metodo: &str, ruta: &str, cuerpo: Option<Value>) -> Resultado<Value> {
        let entidad = offline::ruta_entidad(ruta);
        // Lo encolado va antes que esto: si no, se aplicaría después y lo pisaría.
        if entidad.is_some() && !self.sin_conexion() && self.pendientes() > 0 {
            let _ = self.sincronizar();
        }
        let ruta = self.estado().resolver_ruta(ruta);
        let local_sin_enviar =
            matches!(offline::ruta_entidad(&ruta), Some((_, Some(id))) if id < 0);
        let resultado = if local_sin_enviar {
            Err(ErrorApi {
                estado: None,
                mensaje: "Pendiente de sincronizar".into(),
            })
        } else {
            let cuerpo = cuerpo
                .as_ref()
                .map(|c| self.estado().resolver_referencias(c));
            self.pedir(metodo, &ruta, cuerpo)
        };
        match resultado {
            Err(e) if e.estado.is_none() => {
                let mut estado = self.estado();
                let r = estado.encolar(metodo, &ruta, cuerpo.as_ref(), offline::nueva_clave());
                if r.is_some() {
                    estado.guardar();
                }
                r.ok_or(e)
            }
            r => r,
        }
    }

    /// Envía en orden los cambios hechos sin conexión. Se para al primer fallo de red, 401,
    /// 409 o 5xx (se reintenta luego); otros errores descartan ese cambio, como en móvil.
    pub fn sincronizar(&self) -> Resultado<usize> {
        let _turno = self.sincronizando.lock().unwrap();
        let mut enviadas = 0;
        loop {
            let Some(op) = self.estado().cola.first().cloned() else {
                break;
            };
            let (id, datos, base) = {
                let e = self.estado();
                (
                    e.id_real(&op.entidad, op.id),
                    e.resolver_referencias(&op.datos),
                    format!("/{}", op.entidad),
                )
            };
            let ruta = format!("{base}/{id}");
            let r = match op.tipo {
                Tipo::Crear => self.pedir_con_clave("POST", &base, Some(datos), Some(&op.clave)),
                // Su creación se descartó: no hay a qué aplicarlo.
                _ if id < 0 => Ok(Value::Null),
                Tipo::Actualizar => match self.pedir("PUT", &ruta, Some(datos)) {
                    // Alguien lo borró mientras: se vuelve a crear con la versión local.
                    Err(e) if e.estado == Some(404) => {
                        // Aparte: el candado no puede seguir tomado durante la petición.
                        let cuerpo = self.estado().cuerpo_recreacion(&op);
                        match cuerpo {
                            Some(c) => {
                                self.pedir_con_clave("POST", &base, Some(c), Some(&op.clave))
                            }
                            None => Err(e),
                        }
                    }
                    r => r,
                },
                Tipo::Eliminar => match self.pedir("DELETE", &ruta, None) {
                    Err(e) if e.estado == Some(404) => Ok(Value::Null),
                    r => r,
                },
            };
            let mut estado = self.estado();
            match r {
                Ok(v) => {
                    if let Some(real) = v.get("id").and_then(Value::as_i64)
                        && op.id < 0
                    {
                        estado.registrar_id(&op.entidad, op.id, real);
                    }
                    enviadas += 1;
                }
                Err(e) if e.estado.is_none_or(|s| s == 401 || s == 409 || s >= 500) => {
                    return Err(e);
                }
                Err(e) => eprintln!(
                    "Cambio sin conexión descartado ({} {}): {e}",
                    op.entidad, op.id
                ),
            }
            // Si mientras se enviaba se le sumó otro cambio, se conserva como edición.
            if let Some(primera) = estado.cola.first_mut()
                && primera.clave == op.clave
            {
                if primera.datos == op.datos {
                    estado.cola.remove(0);
                } else if primera.tipo == Tipo::Crear {
                    primera.tipo = Tipo::Actualizar;
                    primera.clave = offline::nueva_clave();
                }
            }
            estado.guardar();
        }
        Ok(enviadas)
    }

    /// Descarga lo que se abre al entrar en cada sección para tenerlo sin conexión.
    pub fn precargar(&self) {
        for ruta in [
            "/tareas/pendientes?limite=100&sinRevision=true",
            "/tareas/pendientes?limite=100&sinRevision=true&todas=true",
            "/tareas?porRevisar=true&limite=100",
            "/tareas?asignadas=true&estado=en_revision&limite=100",
            "/tareas?limite=100",
            "/notas?limite=100",
            "/notas/indice",
            "/carpetas",
            "/tags?limite=100",
            "/plantillas",
            "/recordatorios?limite=100",
            "/organizaciones?limite=50",
            "/permisos/mios",
        ] {
            if self.leer(ruta).is_err() && self.sin_conexion() {
                return;
            }
        }
    }

    pub fn login(&self, email: &str, password: &str) -> Resultado<Login> {
        let r = self.enviar(
            "POST",
            "/auth/login",
            Some(serde_json::json!({ "email": email.trim(), "password": password })),
            None,
        )?;
        if r.get("requiereDosPasos").and_then(Value::as_bool) == Some(true) {
            let token = r["tokenDosPasos"].as_str().unwrap_or_default().to_string();
            return Ok(Login::DosPasos(token));
        }
        self.guardar_sesion(r).map(Login::Sesion)
    }

    pub fn completar_dos_pasos(&self, token: &str, codigo: &str) -> Resultado<Usuario> {
        let r = self.enviar(
            "POST",
            "/auth/login/dos-pasos",
            Some(serde_json::json!({ "tokenDosPasos": token, "codigo": codigo.trim() })),
            None,
        )?;
        self.guardar_sesion(r)
    }

    /// Login con Google: abre el navegador y espera la vuelta en un puerto local
    /// (redirección a loopback, RFC 8252). Bloquea hasta 5 minutos.
    pub fn login_google(&self) -> Resultado<Usuario> {
        let refresh = crate::google::autenticar(&self.base)?;
        llavero::guardar(&refresh);
        self.renovar()
    }

    /// Recupera la sesión guardada en el llavero al arrancar la app. Sin red entra con el
    /// último usuario (modo sin conexión); el token se renueva en la primera petición con red.
    pub fn restaurar(&self) -> Resultado<Usuario> {
        match self.renovar() {
            Err(e) if e.estado.is_none() => {
                let usuario = self
                    .estado()
                    .usuario
                    .clone()
                    .and_then(|u| serde_json::from_value::<Usuario>(u).ok())
                    .ok_or(e)?;
                *self.usuario.lock().unwrap() = Some(usuario.clone());
                Ok(usuario)
            }
            r => r,
        }
    }

    pub fn logout(&self) {
        // Una renovación a medias volvería a guardar la sesión que se está cerrando.
        let _turno = self.renovando.lock().unwrap();
        if let Some(refresh) = llavero::leer() {
            let _ = self.enviar("POST", "/auth/logout", None, Some(&refresh));
        }
        llavero::borrar();
        *self.access_token.lock().unwrap() = None;
        *self.usuario.lock().unwrap() = None;
        self.estado().cerrar_sesion();
    }

    /// Cambia la contraseña actual (`PUT /api/auth/password`); revoca el resto de sesiones.
    pub fn cambiar_password(&self, actual: &str, nueva: &str) -> Resultado<()> {
        let r = self.pedir(
            "PUT",
            "/auth/password",
            Some(serde_json::json!({
                "passwordActual": actual,
                "passwordNueva": nueva,
            })),
        )?;
        if let Some(token) = r.get("accessToken").and_then(Value::as_str)
            && !token.is_empty()
        {
            *self.access_token.lock().unwrap() = Some(token.to_string());
        }
        if let Some(refresh) = r.get("refreshToken").and_then(Value::as_str)
            && !refresh.is_empty()
        {
            llavero::guardar(refresh);
        }
        Ok(())
    }

    /// Cierra todas las sesiones activas en todos los dispositivos (`POST /api/auth/logout-todas`).
    pub fn logout_todas(&self) -> Resultado<()> {
        let r = self.pedir("POST", "/auth/logout-todas", None);
        llavero::borrar();
        *self.access_token.lock().unwrap() = None;
        *self.usuario.lock().unwrap() = None;
        self.estado().cerrar_sesion();
        r.map(|_| ())
    }

    /// Reenvía el correo de verificación de email (`POST /api/auth/verificar-email/reenviar`).
    pub fn reenviar_verificacion_email(&self) -> Resultado<String> {
        let r = self.pedir("POST", "/auth/verificar-email/reenviar", None)?;
        Ok(r.get("mensaje")
            .and_then(Value::as_str)
            .unwrap_or("Correo de verificación enviado.")
            .to_string())
    }

    fn guardar_sesion(&self, r: Value) -> Resultado<Usuario> {
        let sesion: RespuestaSesion = decodificar(r)?;
        if let Some(refresh) = &sesion.refresh_token {
            llavero::guardar(refresh);
        }
        *self.access_token.lock().unwrap() = Some(sesion.access_token);
        *self.usuario.lock().unwrap() = Some(sesion.usuario.clone());
        if let Ok(u) = serde_json::to_value(&sesion.usuario) {
            self.estado().fijar_usuario(u);
        }
        Ok(sesion.usuario)
    }

    /// Renueva tras un 401 salvo que otro hilo ya lo haya hecho mientras tanto.
    fn renovar_si_sigue(&self, token_usado: &Option<String>) -> Resultado<()> {
        let _turno = self.renovando.lock().unwrap();
        if *self.access_token.lock().unwrap() != *token_usado {
            return Ok(());
        }
        self.renovar_con_turno().map(|_| ())
    }

    fn renovar(&self) -> Resultado<Usuario> {
        let _turno = self.renovando.lock().unwrap();
        self.renovar_con_turno()
    }

    /// Solo con `renovando` tomado.
    fn renovar_con_turno(&self) -> Resultado<Usuario> {
        let Some(refresh) = llavero::leer() else {
            return Err(ErrorApi {
                estado: Some(401),
                mensaje: "Sin sesión".into(),
            });
        };
        match self.enviar("POST", "/auth/refresh", None, Some(&refresh)) {
            Ok(r) => self.guardar_sesion(r),
            Err(e) => {
                // Solo se borra si el servidor lo rechazó; un fallo de red conserva la sesión.
                if matches!(e.estado, Some(400 | 401 | 403)) {
                    llavero::borrar();
                }
                Err(e)
            }
        }
    }

    fn pedir(&self, metodo: &str, ruta: &str, cuerpo: Option<Value>) -> Resultado<Value> {
        self.pedir_con_clave(metodo, ruta, cuerpo, None)
    }

    fn pedir_con_clave(
        &self,
        metodo: &str,
        ruta: &str,
        cuerpo: Option<Value>,
        clave: Option<&str>,
    ) -> Resultado<Value> {
        let token_usado = self.access_token.lock().unwrap().clone();
        match self.enviar_con_clave(metodo, ruta, cuerpo.clone(), None, clave) {
            Err(e) if e.estado == Some(401) => {
                self.renovar_si_sigue(&token_usado)?;
                self.enviar_con_clave(metodo, ruta, cuerpo, None, clave)
            }
            r => r,
        }
    }

    fn enviar(
        &self,
        metodo: &str,
        ruta: &str,
        cuerpo: Option<Value>,
        refresh: Option<&str>,
    ) -> Resultado<Value> {
        self.enviar_con_clave(metodo, ruta, cuerpo, refresh, None)
    }

    fn enviar_con_clave(
        &self,
        metodo: &str,
        ruta: &str,
        cuerpo: Option<Value>,
        refresh: Option<&str>,
        clave: Option<&str>,
    ) -> Resultado<Value> {
        let url = format!("{}{}", self.base, ruta);
        let token = self.access_token.lock().unwrap().clone();
        // Macro y no closure: los builders con y sin cuerpo son tipos distintos en ureq.
        macro_rules! cabeceras {
            ($b:expr) => {{
                let mut b = $b
                    .header("X-Client-Platform", "mobile")
                    .header("Accept", "application/json");
                if let Some(t) = &token {
                    b = b.header("Authorization", format!("Bearer {t}"));
                }
                if let Some(r) = refresh {
                    b = b.header("X-Refresh-Token", r);
                }
                if let Some(c) = clave {
                    b = b.header("Idempotency-Key", c);
                }
                b
            }};
        }
        // Importar un lote crea cientos de notas: no cabe en el tope general.
        let agente = if ruta == "/notas/importar" {
            &self.agente_archivos
        } else {
            &self.agente
        };
        let respuesta = match (metodo, cuerpo) {
            ("GET", _) => cabeceras!(agente.get(&url)).call(),
            ("DELETE", _) => cabeceras!(agente.delete(&url)).call(),
            ("PUT", Some(c)) => cabeceras!(agente.put(&url)).send_json(&c),
            ("PUT", None) => cabeceras!(agente.put(&url)).send_empty(),
            (_, Some(c)) => cabeceras!(agente.post(&url)).send_json(&c),
            (_, None) => cabeceras!(agente.post(&url)).send_empty(),
        };
        let respuesta = respuesta.map_err(|e| {
            self.sin_conexion.store(true, Ordering::Relaxed);
            error_transporte(e)
        })?;
        self.sin_conexion.store(false, Ordering::Relaxed);
        respuesta_json(respuesta)
    }

    fn enviar_archivo(&self, ruta: &str, archivo: &std::path::Path) -> Resultado<Value> {
        let url = format!("{}{}", self.base, ruta);
        let token = self.access_token.lock().unwrap().clone();
        let formulario = Form::new().part(
            "archivo",
            Part::file(archivo).map_err(|e| ErrorApi {
                estado: None,
                mensaje: format!("No se pudo leer el archivo: {e}"),
            })?,
        );
        let mut solicitud = self
            .agente_archivos
            .post(&url)
            .header("X-Client-Platform", "mobile")
            .header("Accept", "application/json");
        if let Some(token) = token {
            solicitud = solicitud.header("Authorization", format!("Bearer {token}"));
        }
        let respuesta = solicitud.send(formulario).map_err(error_transporte)?;
        respuesta_json(respuesta)
    }

    fn enviar_bytes(&self, ruta: &str) -> Resultado<Vec<u8>> {
        let url = format!("{}{}", self.base, ruta);
        let token = self.access_token.lock().unwrap().clone();
        let mut solicitud = self
            .agente_archivos
            .get(&url)
            .header("X-Client-Platform", "mobile")
            .header("Accept", "application/octet-stream");
        if let Some(token) = token {
            solicitud = solicitud.header("Authorization", format!("Bearer {token}"));
        }
        let mut respuesta = solicitud.call().map_err(error_transporte)?;
        let estado = respuesta.status().as_u16();
        if estado >= 400 {
            return Err(error_respuesta(respuesta));
        }
        respuesta
            .body_mut()
            .with_config()
            .limit(TOPE_ARCHIVO_BYTES)
            .read_to_vec()
            .map_err(|e| ErrorApi {
                estado: None,
                mensaje: format!("No se pudo descargar el archivo: {e}"),
            })
    }
}

/// Cuenta lo leído, para pintar el progreso de una subida.
struct Contador(std::fs::File, Arc<AtomicU64>);

impl std::io::Read for Contador {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = self.0.read(buf)?;
        self.1.fetch_add(n as u64, Ordering::Relaxed);
        Ok(n)
    }
}

fn escribir_atomico(
    origen: &mut dyn std::io::Read,
    destino: &std::path::Path,
) -> std::io::Result<()> {
    let temporal = destino.with_file_name(format!(".{}.parte", offline::nueva_clave()));
    let resultado = std::fs::File::create_new(&temporal)
        .and_then(|mut salida| std::io::copy(origen, &mut salida))
        .and_then(|_| std::fs::rename(&temporal, destino));
    if resultado.is_err() {
        let _ = std::fs::remove_file(&temporal);
    }
    resultado
}

fn error_local(error: std::io::Error) -> ErrorApi {
    ErrorApi {
        estado: None,
        mensaje: format!("No se pudo usar el archivo: {error}"),
    }
}

fn error_transporte(error: ureq::Error) -> ErrorApi {
    ErrorApi {
        estado: None,
        mensaje: format!("Sin conexión con el servidor ({error})"),
    }
}

fn error_respuesta(mut respuesta: ureq::http::Response<ureq::Body>) -> ErrorApi {
    let estado = respuesta.status().as_u16();
    let texto = respuesta.body_mut().read_to_string().unwrap_or_default();
    let json: Value = serde_json::from_str(&texto).unwrap_or(Value::Null);
    ErrorApi {
        estado: Some(estado),
        mensaje: json["error"]
            .as_str()
            .unwrap_or("Error inesperado del servidor")
            .into(),
    }
}

fn respuesta_json(mut respuesta: ureq::http::Response<ureq::Body>) -> Resultado<Value> {
    let estado = respuesta.status().as_u16();
    if estado >= 400 {
        return Err(error_respuesta(respuesta));
    }
    let texto = respuesta.body_mut().read_to_string().unwrap_or_default();
    let json: Value = serde_json::from_str(&texto).unwrap_or(Value::Null);
    Ok(json)
}

/// Codifica un valor para la query string (sin dependencias para tan poco).
pub fn codificar(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn decodificar<T: DeserializeOwned>(v: Value) -> Resultado<T> {
    serde_json::from_value(v).map_err(|e| ErrorApi {
        estado: None,
        mensaje: format!("Respuesta inesperada del servidor ({e})"),
    })
}

/// Refresh token en el llavero del sistema (Keychain, Credential Manager, Secret Service).
mod llavero {
    fn entrada() -> Option<keyring::Entry> {
        keyring::Entry::new("cosmoflow", "refresh_token").ok()
    }
    pub fn leer() -> Option<String> {
        entrada()?.get_password().ok()
    }
    pub fn guardar(token: &str) {
        if let Some(e) = entrada() {
            let _ = e.set_password(token);
        }
    }
    pub fn borrar() {
        if let Some(e) = entrada() {
            let _ = e.delete_credential();
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn el_tope_de_descarga_admite_archivos_de_tarea_configurables() {
        assert_eq!(super::TOPE_ARCHIVO_BYTES, 100 * 1024 * 1024);
    }

    #[test]
    fn una_descarga_cortada_no_deja_archivo() {
        struct Cortada;
        impl std::io::Read for Cortada {
            fn read(&mut self, _: &mut [u8]) -> std::io::Result<usize> {
                Err(std::io::ErrorKind::ConnectionReset.into())
            }
        }
        let dir = std::env::temp_dir().join(format!("cosmoflow-{}", crate::offline::nueva_clave()));
        std::fs::create_dir_all(&dir).unwrap();
        let destino = dir.join("app.apk");
        assert!(super::escribir_atomico(&mut Cortada, &destino).is_err());
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
        super::escribir_atomico(&mut &b"ok"[..], &destino).unwrap();
        assert_eq!(std::fs::read(&destino).unwrap(), b"ok");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn codifica_busqueda() {
        assert_eq!(super::codificar("diseño web&x"), "dise%C3%B1o%20web%26x");
    }
}
