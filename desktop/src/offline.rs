//! Modo sin conexión, como `mobile/lib/core/offline`:
//!
//! - **Lecturas:** se guarda la última respuesta de cada `GET`; sin red se sirve la guardada
//!   (cualquier sección que se haya visitado o precargado se puede consultar).
//! - **Cambios** en tareas, notas y carpetas **personales**: sin red se encolan (compactados:
//!   crear+editar = crear, crear+borrar = nada…) y se pintan encima de las lecturas guardadas.
//!   `Api::sincronizar` los envía en orden con `Idempotency-Key` y traduce los ids locales
//!   (negativos) a los reales.
//!
//! Todo vive en `<datos del SO>/cosmoflow/offline.json`, legible solo por el usuario.

use std::collections::BTreeMap;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

/// Entidades que se pueden modificar sin conexión (rutas `/tareas`, `/notas`, `/carpetas`).
const ENTIDADES: [&str; 3] = ["tareas", "notas", "carpetas"];
/// Rutas guardadas como máximo; al pasarse se descartan las primeras (orden alfabético).
const MAX_RESPUESTAS: usize = 300;
/// Filtros que no impiden mostrar en un listado lo creado sin conexión.
const FILTROS_NEUTROS: [&str; 5] = ["limite", "pagina", "sinRevision", "todas", "orden"];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tipo {
    Crear,
    Actualizar,
    Eliminar,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Operacion {
    /// `tareas`, `notas` o `carpetas`.
    pub entidad: String,
    pub tipo: Tipo,
    /// Id del servidor, o negativo si se creó sin conexión.
    pub id: i64,
    pub datos: Value,
    /// `Idempotency-Key`: la misma en cada reintento para que el servidor no duplique.
    pub clave: String,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Estado {
    /// Usuario de la última sesión, para entrar sin red. Se borra al cerrar sesión.
    pub usuario: Option<Value>,
    /// Dueño de `respuestas` y `cola`.
    pub usuario_id: Option<i64>,
    pub respuestas: BTreeMap<String, Value>,
    /// Orden en que llegó cada listado de tareas: dice cuál de dos copias es la reciente.
    turnos: BTreeMap<String, u64>,
    ultimo_turno: u64,
    pub cola: Vec<Operacion>,
    ultimo_local: i64,
    /// `tareas:-3` → id real, para resolver lo que se encoló después de crear.
    ids: BTreeMap<String, i64>,
}

fn archivo() -> Option<PathBuf> {
    let base = if cfg!(target_os = "windows") {
        std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
    } else if cfg!(target_os = "macos") {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library/Application Support"))
    } else {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
    };
    base.map(|b| b.join("cosmoflow").join("offline.json"))
}

/// `tareas:-3`.
fn clave_id(entidad: &str, id: i64) -> String {
    format!("{entidad}:{id}")
}

/// `/tareas/5?x=1` → `("tareas", Some(5))`; `/notas` → `("notas", None)`. Otras rutas → `None`.
pub fn ruta_entidad(ruta: &str) -> Option<(&'static str, Option<i64>)> {
    let camino = ruta.split('?').next()?.trim_matches('/');
    let mut partes = camino.split('/');
    let primera = partes.next()?;
    let entidad = ENTIDADES.into_iter().find(|e| *e == primera)?;
    match (partes.next(), partes.next()) {
        (None, _) => Some((entidad, None)),
        (Some(id), None) => id.parse().ok().map(|id| (entidad, Some(id))),
        _ => None,
    }
}

/// `/notas/5/versiones`, `/tareas/5/comentarios`…: sus ids no son de la entidad de la ruta.
fn es_subruta(ruta: &str) -> bool {
    let camino = ruta.split('?').next().unwrap_or(ruta);
    let mut partes = camino.trim_matches('/').split('/').skip(1);
    partes.next().is_some_and(|id| id.parse::<i64>().is_ok()) && partes.next().is_some()
}

/// Respuestas que no se guardan: las búsquedas, y lo que cuelga de una nota (versiones, enlaces
/// entrantes) o la nota suelta, que al buscar una nota por id se confundirían con ella o
/// taparían otra copia más reciente.
fn se_guarda(ruta: &str) -> bool {
    let camino = ruta.split('?').next().unwrap_or(ruta);
    let de_una_nota = camino
        .strip_prefix("/notas/")
        .is_some_and(|r| r.starts_with(|c: char| c == '-' || c.is_ascii_digit()));
    // Las notas y carpetas de un proyecto son compartidas: necesitan red.
    let compartida = matches!(camino, "/notas" | "/notas/indice" | "/carpetas")
        && parametros(ruta).iter().any(|(k, _)| *k == "proyectoId");
    !de_una_nota
        && !compartida
        && camino != "/busqueda"
        && !parametros(ruta)
            .iter()
            .any(|(k, _)| matches!(*k, "busqueda" | "titulo"))
}

fn es_personal(item: &Value) -> bool {
    ["organizacionId", "equipoId", "proyectoId"]
        .iter()
        .all(|c| item.get(*c).is_none_or(Value::is_null))
}

/// Mezcla los campos de `datos` sobre `base`.
fn mezclar(base: &mut Value, datos: &Value) {
    if let (Some(b), Some(d)) = (base.as_object_mut(), datos.as_object()) {
        for (k, v) in d {
            b.insert(k.clone(), v.clone());
        }
    }
}

/// Como `mezclar`, y da id a las subtareas nuevas (el modelo lo exige). Solo para mostrar:
/// lo que va al servidor no lleva esos ids inventados.
fn fusionar(base: &mut Value, datos: &Value) {
    mezclar(base, datos);
    if let Some(subtareas) = base.get_mut("subtareas").and_then(Value::as_array_mut) {
        for (i, s) in subtareas.iter_mut().enumerate() {
            if s.get("id").is_none_or(Value::is_null) {
                s["id"] = json!(-(i as i64) - 1);
            }
        }
    }
}

/// Lo que devolvería el servidor al crear, con los valores por defecto del backend.
fn sintetizar(entidad: &str, id: i64, datos: &Value) -> Value {
    let ahora = jiff::Timestamp::now().to_string();
    let mut base = match entidad {
        "tareas" => json!({
            "contenido": "", "estado": "pendiente", "prioridad": "media", "subtareas": [],
            "bloqueada": false, "tagIds": [], "responsableIds": [], "revisorIds": [],
        }),
        "notas" => json!({ "contenido": "", "isFijada": false, "tagIds": [] }),
        _ => json!({}),
    };
    base["id"] = json!(id);
    base["createdAt"] = json!(ahora);
    base["updatedAt"] = json!(ahora);
    fusionar(&mut base, datos);
    base
}

/// Lista de elementos de una respuesta: `{ datos: [...] }` o `[...]`.
fn lista_mut(valor: &mut Value) -> Option<&mut Vec<Value>> {
    if valor.is_array() {
        return valor.as_array_mut();
    }
    valor.get_mut("datos").and_then(Value::as_array_mut)
}

fn id_de(v: &Value) -> Option<i64> {
    v.get("id").and_then(Value::as_i64)
}

/// Parámetros de la query (`a=1&b=2`) sin decodificar.
fn parametros(ruta: &str) -> Vec<(&str, &str)> {
    ruta.split_once('?')
        .map(|(_, q)| q.split('&').filter_map(|p| p.split_once('=')).collect())
        .unwrap_or_default()
}

/// Filtros de la query que cambian el resultado (sin `limite` ni `busqueda`), ordenados.
fn filtros_de(ruta: &str) -> Vec<(&str, &str)> {
    let mut filtros: Vec<_> = parametros(ruta)
        .into_iter()
        .filter(|(k, _)| !matches!(*k, "limite" | "busqueda"))
        .collect();
    filtros.sort();
    filtros
}

/// Inverso de `api::codificar` (porcentajes UTF-8).
pub fn decodificar_param(s: &str) -> String {
    let b = s.as_bytes();
    let mut salida = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%'
            && let Some(byte) = s
                .get(i + 1..i + 3)
                .and_then(|h| u8::from_str_radix(h, 16).ok())
        {
            salida.push(byte);
            i += 3;
            continue;
        }
        salida.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&salida).into_owned()
}

impl Estado {
    pub fn cargar() -> Self {
        archivo()
            .and_then(|a| std::fs::read_to_string(a).ok())
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default()
    }

    pub fn guardar(&self) {
        let Some(archivo) = archivo() else { return };
        let Ok(json) = serde_json::to_vec(self) else {
            return;
        };
        let r = archivo
            .parent()
            .map_or(Ok(()), std::fs::create_dir_all)
            .and_then(|()| escribir_privado(&archivo, &json));
        if let Err(e) = r {
            eprintln!("No se pudo guardar la copia sin conexión: {e}");
        }
    }

    /// Al iniciar sesión: si es otra persona, lo de la anterior se descarta.
    pub fn fijar_usuario(&mut self, usuario: Value) {
        let id = id_de(&usuario);
        if self.usuario_id != id {
            *self = Self {
                usuario_id: id,
                ..Self::default()
            };
        }
        self.usuario = Some(usuario);
        self.guardar();
    }

    /// Al cerrar sesión se borra lo leído; la cola se conserva para su dueño.
    pub fn cerrar_sesion(&mut self) {
        self.usuario = None;
        self.respuestas.clear();
        self.turnos.clear();
        self.guardar();
    }

    /// Guarda la respuesta de un `GET`. Devuelve `false` si no cambió nada.
    pub fn guardar_respuesta(&mut self, ruta: &str, valor: &Value) -> bool {
        // Las búsquedas se resuelven filtrando el listado guardado.
        if !se_guarda(ruta) {
            return false;
        }
        // Aunque no cambie, pasa a ser la más reciente.
        let renovada = matches!(
            ruta.split('?').next(),
            Some("/tareas" | "/tareas/pendientes")
        ) && self.turnos.get(ruta) != Some(&self.ultimo_turno);
        if renovada {
            self.ultimo_turno += 1;
            self.turnos.insert(ruta.to_string(), self.ultimo_turno);
        }
        if self.respuestas.get(ruta) == Some(valor) {
            return renovada;
        }
        self.respuestas.insert(ruta.to_string(), valor.clone());
        while self.respuestas.len() > MAX_RESPUESTAS {
            if let Some((descartada, _)) = self.respuestas.pop_first() {
                self.turnos.remove(&descartada);
            }
        }
        true
    }

    /// Respuesta sin conexión: la guardada (o el listado sin `busqueda`, filtrado) con la cola encima.
    pub fn leer(&self, ruta: &str) -> Option<Value> {
        if let Some((entidad, Some(id))) = ruta_entidad(ruta) {
            return self.item(entidad, id);
        }
        // Un listado de tareas filtrado se recalcula si no está guardado o hay cambios
        // pendientes, que pueden meter o sacar elementos del filtro.
        if (!self.respuestas.contains_key(ruta) || !self.cola.is_empty())
            && let Some(v) = self.filtrar_tareas(ruta)
        {
            return Some(v);
        }
        if let Some(v) = self.respuestas.get(ruta) {
            return Some(self.aplicar_cola(ruta, v.clone()));
        }
        let busqueda = parametros(ruta)
            .into_iter()
            .find(|(k, _)| *k == "busqueda")
            .map(|(_, v)| decodificar_param(v).to_lowercase())?;
        let (camino, _) = ruta.split_once('?')?;
        let filtros = filtros_de(ruta);
        // El listado guardado puede tener otro `limite`: vale cualquiera con los mismos filtros.
        let (base_ruta, base) = self
            .respuestas
            .iter()
            .find(|(r, _)| r.split('?').next() == Some(camino) && filtros_de(r) == filtros)?;
        let mut valor = self.aplicar_cola(base_ruta, base.clone());
        if let Some(lista) = lista_mut(&mut valor) {
            lista.retain(|v| {
                ["titulo", "contenido", "nombre"].iter().any(|c| {
                    v.get(*c)
                        .and_then(Value::as_str)
                        .is_some_and(|t| t.to_lowercase().contains(&busqueda))
                })
            });
        }
        Some(valor)
    }

    /// `/tareas` o `/tareas/pendientes` con filtros u orden, resueltos sobre el listado
    /// guardado del mismo contexto, completado con la respuesta guardada de la ruta. `None` si la ruta no filtra o no hay de dónde partir.
    fn filtrar_tareas(&self, ruta: &str) -> Option<Value> {
        let camino = ruta.split('?').next()?;
        let contexto: &[&str] = match camino {
            "/tareas" => &[
                "asignadas",
                "asignadasPorMi",
                "porRevisar",
                "organizacionId",
                "equipoId",
                "proyectoId",
            ],
            "/tareas/pendientes" => &["sinRevision", "todas"],
            _ => return None,
        };
        let separar = |r: &str| {
            let (mut base, filtros): (Vec<_>, Vec<_>) = parametros(r)
                .into_iter()
                .filter(|(k, _)| !matches!(*k, "limite" | "pagina"))
                .map(|(k, v)| (k.to_string(), decodificar_param(v)))
                .partition(|(k, _)| contexto.contains(&k.as_str()));
            base.sort();
            (base, filtros)
        };
        let (base, filtros) = separar(ruta);
        if filtros.is_empty() {
            return None;
        }
        let turno = |r: &str| self.turnos.get(r).copied().unwrap_or(0);
        let (base_ruta, guardada) = self
            .respuestas
            .iter()
            .filter(|(r, _)| {
                let (b, f) = separar(r);
                r.split('?').next() == Some(camino) && b == base && f.is_empty()
            })
            .max_by_key(|(r, _)| turno(r))?;
        let valor = match self.respuestas.get(ruta) {
            // En empate (copia de una versión anterior) manda la de la propia ruta.
            Some(exacta) if turno(ruta) >= turno(base_ruta) => {
                self.completar(exacta.clone(), guardada, false)
            }
            Some(exacta) => self.completar(guardada.clone(), exacta, true),
            None => guardada.clone(),
        };
        let mut valor = self.aplicar_cola(base_ruta, valor);
        let lista = lista_mut(&mut valor)?;
        lista.retain(|t| filtros.iter().all(|(k, v)| cumple(t, k, v)));
        let orden = filtros.iter().find(|(k, _)| k == "orden");
        ordenar_tareas(lista, orden.map(|(_, v)| v.as_str()));
        let total = lista.len();
        if valor.get("totalElementos").is_some() {
            valor["totalElementos"] = json!(total);
        }
        Some(valor)
    }

    /// Añade a la copia `reciente` lo que solo está en la `vieja` y aquella no puede saber: lo
    /// que tiene cambios en cola (puede pasar a cumplir el filtro) y, si `reciente` es el
    /// listado sin filtrar y llegó cortado, lo que quedó fuera. Lo demás que le falta se borró o
    /// ya no cumple.
    fn completar(&self, mut reciente: Value, vieja: &Value, es_base: bool) -> Value {
        let total = reciente.get("totalElementos").and_then(Value::as_u64);
        let mut vieja = vieja.clone();
        let (Some(lista), Some(otras)) = (lista_mut(&mut reciente), lista_mut(&mut vieja)) else {
            return reciente;
        };
        let cortada = es_base && total.is_some_and(|t| t > lista.len() as u64);
        for t in otras.drain(..) {
            let id = id_de(&t);
            let en_cola = || {
                self.cola
                    .iter()
                    .any(|o| o.entidad == "tareas" && Some(o.id) == id)
            };
            if (cortada || en_cola()) && !lista.iter().any(|x| id_de(x) == id) {
                lista.push(t);
            }
        }
        reciente
    }

    /// Un elemento por id, buscado en todo lo guardado y con sus cambios pendientes aplicados.
    pub fn item(&self, entidad: &str, id: i64) -> Option<Value> {
        let prefijo = format!("/{entidad}");
        let guardado = self
            .respuestas
            .iter()
            // El índice no trae el contenido: editar sobre él lo borraría.
            .filter(|(r, _)| r.starts_with(&prefijo) && *r != "/notas/indice" && !es_subruta(r))
            .find_map(|(_, v)| {
                let mut v = v.clone();
                if id_de(&v) == Some(id) {
                    return Some(v);
                }
                lista_mut(&mut v)?
                    .iter()
                    .find(|e| id_de(e) == Some(id))
                    .cloned()
            });
        let mut item = guardado;
        for op in self
            .cola
            .iter()
            .filter(|o| o.entidad == entidad && o.id == id)
        {
            match op.tipo {
                Tipo::Crear => item = Some(sintetizar(entidad, id, &op.datos)),
                Tipo::Actualizar => {
                    if let Some(i) = item.as_mut() {
                        fusionar(i, &op.datos);
                    }
                }
                Tipo::Eliminar => item = None,
            }
        }
        item
    }

    /// Pinta la cola sobre una respuesta guardada (listado o elemento suelto).
    pub fn aplicar_cola(&self, ruta: &str, mut valor: Value) -> Value {
        if es_subruta(ruta) {
            return valor;
        }
        let camino = ruta.split('?').next().unwrap_or(ruta);
        let Some(entidad) = ENTIDADES
            .into_iter()
            .find(|e| camino.trim_start_matches('/').split('/').next() == Some(*e))
        else {
            return valor;
        };
        let pendientes = camino == "/tareas/pendientes";
        let admite_nuevas = matches!(
            camino,
            "/tareas" | "/tareas/pendientes" | "/notas" | "/notas/indice" | "/carpetas"
        ) && parametros(ruta)
            .iter()
            .all(|(k, _)| FILTROS_NEUTROS.contains(k));
        for op in self.cola.iter().filter(|o| o.entidad == entidad) {
            let Some(lista) = lista_mut(&mut valor) else {
                if id_de(&valor) == Some(op.id) && op.tipo == Tipo::Actualizar {
                    fusionar(&mut valor, &op.datos);
                }
                continue;
            };
            match op.tipo {
                Tipo::Crear if admite_nuevas => {
                    lista.insert(0, sintetizar(entidad, op.id, &op.datos));
                }
                Tipo::Crear => {}
                Tipo::Actualizar => {
                    if let Some(e) = lista.iter_mut().find(|e| id_de(e) == Some(op.id)) {
                        fusionar(e, &op.datos);
                    }
                }
                Tipo::Eliminar => lista.retain(|e| id_de(e) != Some(op.id)),
            }
            if pendientes {
                lista.retain(|e| {
                    matches!(
                        e.get("estado").and_then(Value::as_str),
                        Some("pendiente" | "en_progreso" | "en_revision") | None
                    )
                });
            }
        }
        valor
    }

    /// Encola un cambio hecho sin red y devuelve lo que habría respondido el servidor
    /// (quien llama persiste con `guardar`). `None` si no se puede hacer sin conexión (no es personal o no se conoce el elemento).
    pub fn encolar(
        &mut self,
        metodo: &str,
        ruta: &str,
        cuerpo: Option<&Value>,
        clave: String,
    ) -> Option<Value> {
        let (entidad, id) = ruta_entidad(ruta)?;
        let datos = cuerpo.cloned().unwrap_or_else(|| json!({}));
        let (tipo, id, respuesta) = match (metodo, id) {
            ("POST", None) if es_personal(&datos) => {
                self.ultimo_local -= 1;
                let id = self.ultimo_local;
                (Tipo::Crear, id, sintetizar(entidad, id, &datos))
            }
            ("PUT", Some(id)) => {
                let mut item = self.item(entidad, id).filter(es_personal)?;
                fusionar(&mut item, &datos);
                (Tipo::Actualizar, id, item)
            }
            ("DELETE", Some(id)) => {
                self.item(entidad, id).filter(es_personal)?;
                (Tipo::Eliminar, id, Value::Null)
            }
            _ => return None,
        };
        self.cola = compactar(
            std::mem::take(&mut self.cola),
            Operacion {
                entidad: entidad.into(),
                tipo,
                id,
                datos,
                clave,
            },
        );
        Some(respuesta)
    }

    /// Id real de algo creado sin conexión (o el mismo si ya lo era).
    pub fn id_real(&self, entidad: &str, id: i64) -> i64 {
        if id >= 0 {
            return id;
        }
        self.ids.get(&clave_id(entidad, id)).copied().unwrap_or(id)
    }

    pub fn registrar_id(&mut self, entidad: &str, local: i64, real: i64) {
        self.ids.insert(clave_id(entidad, local), real);
    }

    /// Sustituye en la ruta un id local ya enviado (`/tareas/-2` → `/tareas/57`).
    pub fn resolver_ruta(&self, ruta: &str) -> String {
        match ruta_entidad(ruta) {
            Some((entidad, Some(id))) if id < 0 => {
                ruta.replacen(&id.to_string(), &self.id_real(entidad, id).to_string(), 1)
            }
            _ => ruta.to_string(),
        }
    }

    /// Referencias a otros elementos creados sin conexión (`carpetaId`, `padreId`, `dependeDeId`).
    pub fn resolver_referencias(&self, datos: &Value) -> Value {
        let mut salida = datos.clone();
        for (campo, entidad) in [
            ("carpetaId", "carpetas"),
            ("padreId", "carpetas"),
            ("dependeDeId", "tareas"),
        ] {
            if let Some(id) = salida.get(campo).and_then(Value::as_i64) {
                salida[campo] = json!(self.id_real(entidad, id));
            }
        }
        salida
    }

    /// Cuerpo para volver a crear algo que se editó sin red y otro borró del servidor.
    pub fn cuerpo_recreacion(&self, op: &Operacion) -> Option<Value> {
        let campos: &[&str] = match op.entidad.as_str() {
            "tareas" => &[
                "titulo",
                "contenido",
                "estado",
                "prioridad",
                "fechaInicio",
                "fechaVencimiento",
                "color",
                "isFijada",
                "dependeDeId",
                "recurrencia",
                "tagIds",
            ],
            "notas" => &[
                "titulo",
                "contenido",
                "color",
                "isFijada",
                "tagIds",
                "carpetaId",
            ],
            _ => return None,
        };
        let item = self.item(&op.entidad, op.id)?;
        let mut cuerpo = Map::new();
        for c in campos {
            if let Some(v) = item.get(*c) {
                cuerpo.insert((*c).into(), v.clone());
            }
        }
        if let Some(subtareas) = item.get("subtareas").and_then(Value::as_array) {
            let subtareas: Vec<Value> = subtareas
                .iter()
                .map(|s| json!({ "titulo": s["titulo"], "completada": s["completada"] }))
                .collect();
            cuerpo.insert("subtareas".into(), json!(subtareas));
        }
        Some(self.resolver_referencias(&Value::Object(cuerpo)))
    }
}

/// El filtro de `GET /tareas` y `/tareas/pendientes` aplicado a una tarea guardada.
fn cumple(t: &Value, filtro: &str, valor: &str) -> bool {
    let texto = |campo: &str| t.get(campo).and_then(Value::as_str);
    let numero = |campo: &str| t.get(campo).and_then(Value::as_i64);
    let tiene = |campo: &str| numero(campo).is_some();
    let en_lista = |campo: &str| {
        t.get(campo)
            .and_then(Value::as_array)
            .is_some_and(|l| l.iter().any(|x| x.as_i64() == valor.parse().ok()))
    };
    let vence = texto("fechaVencimiento");
    let es = |campo: &str| numero(campo) == valor.parse().ok();
    match filtro {
        "estado" => texto("estado") == Some(valor),
        "prioridad" => texto("prioridad") == Some(valor),
        "tagId" => en_lista("tagIds"),
        "responsableId" => en_lista("responsableIds"),
        "fijada" => t.get("isFijada").and_then(Value::as_bool) == Some(valor == "true"),
        // Como el backend: solo por título.
        "busqueda" => {
            texto("titulo").is_some_and(|x| x.to_lowercase().contains(&valor.to_lowercase()))
        }
        // Fechas ISO: el orden de texto es el cronológico.
        "venceDesde" => vence.is_some_and(|v| v >= valor),
        "venceHasta" => vence.is_some_and(|v| v <= valor),
        "sinFecha" => vence.is_none(),
        "tipo" => match valor {
            "personal" => !tiene("organizacionId"),
            "organizacion" => tiene("organizacionId") && !tiene("equipoId") && !tiene("proyectoId"),
            "equipo" => tiene("equipoId"),
            _ => tiene("proyectoId"),
        },
        // La organización sola, sin lo de sus equipos y proyectos.
        "organizacionId" => es("organizacionId") && !tiene("equipoId") && !tiene("proyectoId"),
        "equipoId" => es("equipoId"),
        "proyectoId" => es("proyectoId"),
        _ => true,
    }
}

/// El `orderByTareas` del backend: fijadas primero y el `orden` pedido (RN-43 por defecto).
fn ordenar_tareas(lista: &mut [Value], orden: Option<&str>) {
    let texto = |t: &Value, c: &str| t.get(c).and_then(Value::as_str).unwrap_or("").to_string();
    let fijada = |t: &Value| t.get("isFijada").and_then(Value::as_bool) == Some(true);
    let peso = |t: &Value| match t.get("prioridad").and_then(Value::as_str) {
        Some("alta") => 3,
        Some("media") => 2,
        _ => 1,
    };
    lista.sort_by(|a, b| {
        let (va, vb) = (texto(a, "fechaVencimiento"), texto(b, "fechaVencimiento"));
        // Sin fecha al final en los dos sentidos.
        let sin_fecha = va.is_empty().cmp(&vb.is_empty());
        let prioridad = peso(b).cmp(&peso(a));
        let creada = texto(a, "createdAt").cmp(&texto(b, "createdAt"));
        fijada(b).cmp(&fijada(a)).then_with(|| match orden {
            Some("vencimiento_desc") => sin_fecha
                .then_with(|| vb.cmp(&va))
                .then(prioridad)
                .then_with(|| id_de(b).cmp(&id_de(a))),
            Some("recientes") => creada.reverse().then_with(|| id_de(b).cmp(&id_de(a))),
            Some("antiguas") => creada.then_with(|| id_de(a).cmp(&id_de(b))),
            _ => sin_fecha
                .then_with(|| va.cmp(&vb))
                .then(prioridad)
                .then_with(|| id_de(a).cmp(&id_de(b))),
        })
    });
}

/// Compacta una operación nueva con la pendiente del mismo elemento (como móvil).
fn compactar(mut cola: Vec<Operacion>, nueva: Operacion) -> Vec<Operacion> {
    let Some(i) = cola
        .iter()
        .position(|o| o.entidad == nueva.entidad && o.id == nueva.id)
    else {
        cola.push(nueva);
        return cola;
    };
    let previa = &mut cola[i];
    match (previa.tipo, nueva.tipo) {
        (Tipo::Crear | Tipo::Actualizar, Tipo::Actualizar) => {
            mezclar(&mut previa.datos, &nueva.datos)
        }
        (Tipo::Crear, Tipo::Eliminar) => {
            cola.remove(i);
        }
        (Tipo::Actualizar, Tipo::Eliminar) => *previa = nueva,
        _ => cola.push(nueva),
    }
    cola
}

/// `Idempotency-Key` aleatoria (32 hex).
pub fn nueva_clave() -> String {
    let mut bytes = [0u8; 16];
    let _ = getrandom::fill(&mut bytes);
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(unix)]
fn escribir_privado(ruta: &std::path::Path, datos: &[u8]) -> std::io::Result<()> {
    use std::io::Write as _;
    use std::os::unix::fs::OpenOptionsExt as _;
    let temporal = ruta.with_extension("json.tmp");
    let mut f = std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(&temporal)?;
    f.write_all(datos)?;
    std::fs::rename(temporal, ruta)
}

#[cfg(not(unix))]
fn escribir_privado(ruta: &std::path::Path, datos: &[u8]) -> std::io::Result<()> {
    let temporal = ruta.with_extension("json.tmp");
    std::fs::write(&temporal, datos)?;
    std::fs::rename(temporal, ruta)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn estado_con_tareas() -> Estado {
        let mut e = Estado::default();
        e.guardar_respuesta(
            "/tareas?limite=100",
            &json!({ "datos": [
                { "id": 1, "titulo": "Comprar pan", "estado": "pendiente", "organizacionId": null },
                { "id": 2, "titulo": "De equipo", "estado": "pendiente", "organizacionId": 9 },
            ], "totalElementos": 2 }),
        );
        e
    }

    fn encolar(e: &mut Estado, metodo: &str, ruta: &str, cuerpo: Value) -> Option<Value> {
        let cuerpo = (!cuerpo.is_null()).then_some(cuerpo);
        e.encolar(metodo, ruta, cuerpo.as_ref(), nueva_clave())
    }

    #[test]
    fn reconoce_rutas_de_entidades() {
        assert_eq!(ruta_entidad("/tareas"), Some(("tareas", None)));
        assert_eq!(ruta_entidad("/notas/-3"), Some(("notas", Some(-3))));
        assert_eq!(ruta_entidad("/tareas/pendientes?limite=1"), None);
        assert_eq!(ruta_entidad("/tareas/5/comentarios"), None);
        assert_eq!(ruta_entidad("/tags"), None);
    }

    #[test]
    fn la_cola_no_toca_las_subrutas_aunque_coincidan_los_ids() {
        let mut e = Estado::default();
        e.guardar_respuesta(
            "/notas?limite=100",
            &json!({ "datos": [{ "id": 5, "titulo": "Nota" }, { "id": 6, "titulo": "Otra" }] }),
        );
        encolar(&mut e, "PUT", "/notas/5", json!({ "titulo": "Editada" })).unwrap();
        encolar(&mut e, "DELETE", "/notas/6", Value::Null).unwrap();

        let versiones = json!([{ "id": 5, "titulo": "Vieja" }, { "id": 6, "titulo": "Más vieja" }]);
        for ruta in ["/notas/9/versiones", "/notas/9/enlaces-entrantes?x=1"] {
            assert_eq!(e.aplicar_cola(ruta, versiones.clone()), versiones);
        }
        let version = json!({ "id": 5, "titulo": "Vieja" });
        assert_eq!(
            e.aplicar_cola("/notas/9/versiones/5", version.clone()),
            version
        );
        // La nota suelta y los listados sí la reciben.
        assert_eq!(e.aplicar_cola("/notas/5", version)["titulo"], "Editada");
        assert_eq!(
            e.leer("/notas?limite=100").unwrap()["datos"]
                .as_array()
                .unwrap()
                .len(),
            1
        );
    }

    #[test]
    fn un_comentario_guardado_no_se_confunde_con_una_tarea() {
        let mut e = Estado::default();
        e.guardar_respuesta(
            "/tareas/9/comentarios",
            &json!([{ "id": 5, "contenido": "Hola" }]),
        );
        assert!(e.item("tareas", 5).is_none());
        assert!(encolar(&mut e, "DELETE", "/tareas/5", Value::Null).is_none());
    }

    #[test]
    fn crear_editar_y_borrar_se_ven_sin_red_y_se_compactan() {
        let mut e = estado_con_tareas();
        let nueva = encolar(&mut e, "POST", "/tareas", json!({ "titulo": "Offline" })).unwrap();
        assert_eq!(nueva["id"], json!(-1));
        assert_eq!(nueva["estado"], json!("pendiente"));
        encolar(&mut e, "PUT", "/tareas/-1", json!({ "prioridad": "alta" })).unwrap();
        encolar(
            &mut e,
            "PUT",
            "/tareas/1",
            json!({ "estado": "completada" }),
        )
        .unwrap();
        assert_eq!(e.cola.len(), 2, "crear+editar se juntan");
        assert_eq!(e.cola[0].datos["prioridad"], json!("alta"));
        encolar(
            &mut e,
            "PUT",
            "/tareas/-1",
            json!({ "subtareas": [{ "titulo": "s", "completada": false }] }),
        );
        assert!(
            e.cola[0].datos["subtareas"][0].get("id").is_none(),
            "no inventa ids para el servidor"
        );
        assert_eq!(
            e.leer("/tareas/-1").unwrap()["subtareas"][0]["id"],
            json!(-1)
        );

        let lista = e.leer("/tareas?limite=100").unwrap();
        let titulos: Vec<_> = lista["datos"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| t["titulo"].as_str().unwrap())
            .collect();
        assert_eq!(titulos, ["Offline", "Comprar pan", "De equipo"]);
        assert_eq!(lista["datos"][1]["estado"], json!("completada"));
        assert_eq!(e.leer("/tareas/1").unwrap()["estado"], json!("completada"));

        encolar(&mut e, "DELETE", "/tareas/-1", Value::Null).unwrap();
        assert_eq!(e.cola.len(), 1, "crear+borrar desaparece");
        assert!(e.leer("/tareas/-1").is_none());
    }

    #[test]
    fn no_encola_lo_que_no_es_personal_ni_otras_rutas() {
        let mut e = estado_con_tareas();
        assert!(encolar(&mut e, "PUT", "/tareas/2", json!({ "titulo": "x" })).is_none());
        assert!(encolar(&mut e, "PUT", "/tareas/99", json!({ "titulo": "x" })).is_none());
        assert!(
            encolar(
                &mut e,
                "POST",
                "/tareas",
                json!({ "titulo": "x", "proyectoId": 3 })
            )
            .is_none()
        );
        assert!(encolar(&mut e, "POST", "/tags", json!({ "nombre": "x" })).is_none());
    }

    #[test]
    fn busqueda_sin_red_filtra_el_listado_guardado() {
        let e = estado_con_tareas();
        let r = e.leer("/tareas?limite=20&busqueda=pan").unwrap();
        assert_eq!(r["datos"].as_array().unwrap().len(), 1);
        let r = e
            .leer("/tareas?limite=20&busqueda=pan&estado=completada")
            .unwrap();
        assert!(r["datos"].as_array().unwrap().is_empty());
        assert!(e.leer("/notas?limite=20&busqueda=pan").is_none());
    }

    #[test]
    fn sin_red_filtra_y_ordena_el_listado_guardado() {
        let mut e = Estado::default();
        e.guardar_respuesta(
            "/tareas?limite=100",
            &json!({ "datos": [
                { "id": 1, "titulo": "a", "estado": "pendiente", "prioridad": "alta",
                  "fechaVencimiento": "2026-12-01", "createdAt": "2026-01-01", "tagIds": [7] },
                { "id": 2, "titulo": "b", "estado": "completada", "prioridad": "baja",
                  "fechaVencimiento": null, "createdAt": "2026-03-01" },
                { "id": 3, "titulo": "c", "estado": "pendiente", "prioridad": "media",
                  "fechaVencimiento": "2026-12-09", "createdAt": "2026-02-01",
                  "isFijada": false },
            ], "totalElementos": 3 }),
        );
        let ids = |e: &Estado, ruta: &str| -> Vec<i64> {
            e.leer(ruta).unwrap()["datos"]
                .as_array()
                .unwrap()
                .iter()
                .filter_map(id_de)
                .collect()
        };
        assert_eq!(ids(&e, "/tareas?limite=100&estado=pendiente"), [1, 3]);
        assert_eq!(ids(&e, "/tareas?limite=100&tagId=7"), [1]);
        assert_eq!(
            ids(&e, "/tareas?limite=100&orden=vencimiento_desc"),
            [3, 1, 2]
        );
        assert_eq!(ids(&e, "/tareas?limite=100&orden=recientes"), [2, 3, 1]);
        assert_eq!(ids(&e, "/tareas?limite=100&orden=antiguas"), [1, 3, 2]);
        // Lo creado y editado sin red entra o sale del filtro.
        encolar(&mut e, "POST", "/tareas", json!({ "titulo": "nueva" })).unwrap();
        encolar(
            &mut e,
            "PUT",
            "/tareas/1",
            json!({ "estado": "completada" }),
        )
        .unwrap();
        assert_eq!(ids(&e, "/tareas?limite=100&estado=pendiente"), [3, -1]);
        // Sin el listado del mismo contexto no se inventa el resultado.
        assert!(
            e.leer("/tareas?limite=100&asignadas=true&estado=pendiente")
                .is_none()
        );
    }

    fn ids_de(e: &Estado, ruta: &str) -> Vec<i64> {
        e.leer(ruta).unwrap()["datos"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(id_de)
            .collect()
    }

    fn listado(tareas: &[(i64, &str)]) -> Value {
        let datos: Vec<_> = tareas
            .iter()
            .map(|(id, estado)| json!({ "id": id, "titulo": "t", "estado": estado }))
            .collect();
        json!({ "totalElementos": datos.len(), "datos": datos })
    }

    #[test]
    fn la_copia_filtrada_mas_nueva_no_se_pierde_con_cambios_en_cola() {
        const FILTRADA: &str = "/tareas?limite=100&estado=pendiente";
        let mut e = Estado::default();
        e.guardar_respuesta(
            "/tareas?limite=100",
            &listado(&[(1, "en_progreso"), (2, "pendiente"), (3, "pendiente")]),
        );
        // Después: 1 volvió a pendiente, 2 se borró y 3 ya no cumple; 4 y 5 son nuevas.
        e.guardar_respuesta(
            FILTRADA,
            &listado(&[(1, "pendiente"), (4, "pendiente"), (5, "pendiente")]),
        );
        encolar(
            &mut e,
            "PUT",
            "/tareas/4",
            json!({ "estado": "en_progreso" }),
        )
        .unwrap();
        assert_eq!(ids_de(&e, FILTRADA), [1, 5]);
        // Lo que la cola mete en el filtro se toma del listado, aunque sea viejo.
        encolar(&mut e, "PUT", "/tareas/3", json!({ "estado": "pendiente" })).unwrap();
        assert_eq!(ids_de(&e, FILTRADA), [1, 3, 5]);
        encolar(&mut e, "DELETE", "/tareas/5", Value::Null).unwrap();
        assert_eq!(ids_de(&e, FILTRADA), [1, 3]);
    }

    #[test]
    fn el_listado_mas_nuevo_manda_sobre_la_copia_filtrada() {
        const FILTRADA: &str = "/tareas/pendientes?limite=100&tipo=personal";
        const BASE: &str = "/tareas/pendientes?limite=100";
        let mut e = Estado::default();
        e.guardar_respuesta(BASE, &listado(&[(1, "pendiente"), (2, "pendiente")]));
        e.guardar_respuesta(FILTRADA, &listado(&[(1, "pendiente"), (2, "pendiente")]));
        // La 2 se borró y el listado se volvió a pedir después que la filtrada.
        e.guardar_respuesta(BASE, &listado(&[(1, "pendiente")]));
        encolar(&mut e, "POST", "/tareas", json!({ "titulo": "n" })).unwrap();
        assert_eq!(ids_de(&e, FILTRADA), [-1, 1]);
        // Si llegó cortado, lo que quedó fuera sigue en la copia filtrada.
        e.guardar_respuesta(
            BASE,
            &json!({ "totalElementos": 2, "datos": [{ "id": 1, "estado": "pendiente" }] }),
        );
        assert_eq!(ids_de(&e, FILTRADA), [-1, 1, 2]);
    }

    #[test]
    fn sin_red_filtra_pendientes() {
        let mut e = Estado::default();
        e.guardar_respuesta(
            "/tareas/pendientes?limite=100&sinRevision=true",
            &json!({ "datos": [
                { "id": 1, "titulo": "a", "estado": "pendiente", "fechaVencimiento": "2026-12-01" },
                { "id": 2, "titulo": "b", "estado": "pendiente", "fechaVencimiento": null,
                  "organizacionId": 4, "equipoId": 1 },
            ], "totalElementos": 2 }),
        );
        let total = |f: &str| {
            let ruta = format!("/tareas/pendientes?limite=100&sinRevision=true{f}");
            e.leer(&ruta).map(|v| v["totalElementos"].as_i64().unwrap())
        };
        assert_eq!(total("&venceHasta=2026-12-22"), Some(1));
        assert_eq!(total("&sinFecha=true"), Some(1));
        assert_eq!(total("&tipo=equipo"), Some(1));
        assert_eq!(total("&organizacionId=4"), Some(0));
        assert_eq!(total("&tipo=personal&sinFecha=true"), Some(0));
        // «Todas» es otro listado: no se ha guardado.
        assert_eq!(total("&todas=true&tipo=equipo"), None);
    }

    #[test]
    fn el_indice_de_notas_no_hace_pasar_por_vacia_una_nota() {
        let mut e = Estado::default();
        e.guardar_respuesta(
            "/notas/indice",
            &json!([{ "id": 1, "titulo": "a" }, { "id": 2, "titulo": "b" }]),
        );
        e.guardar_respuesta(
            "/notas?limite=100",
            &json!({ "datos": [{ "id": 1, "titulo": "a", "contenido": "texto" }] }),
        );
        assert_eq!(e.leer("/notas/1").unwrap()["contenido"], json!("texto"));
        assert!(e.leer("/notas/2").is_none());
        // Lo creado sin red aparece también en la cuadrícula.
        encolar(&mut e, "POST", "/notas", json!({ "titulo": "c" })).unwrap();
        assert_eq!(e.leer("/notas/indice").unwrap()[0]["titulo"], json!("c"));
    }

    #[test]
    fn no_guarda_busquedas_ni_lo_que_cuelga_de_una_nota() {
        let mut e = Estado::default();
        for ruta in [
            "/busqueda?q=pan",
            "/notas?limite=100&busqueda=pan",
            "/notas?limite=1&titulo=Pan",
            "/notas/5",
            "/notas/5/versiones",
            "/notas/5/enlaces-entrantes",
            "/notas?limite=100&proyectoId=3",
            "/notas/indice?proyectoId=3",
            "/carpetas?proyectoId=3",
        ] {
            assert!(!e.guardar_respuesta(ruta, &json!([{ "id": 3 }])), "{ruta}");
        }
        for ruta in [
            "/notas?limite=100",
            "/notas/indice",
            "/notas/papelera?limite=100",
            "/permisos/mios",
        ] {
            assert!(e.guardar_respuesta(ruta, &json!([])), "{ruta}");
        }
    }

    #[test]
    fn resuelve_ids_locales_en_rutas_y_referencias() {
        let mut e = Estado::default();
        e.registrar_id("carpetas", -4, 40);
        e.registrar_id("tareas", -2, 57);
        assert_eq!(e.resolver_ruta("/tareas/-2"), "/tareas/57");
        assert_eq!(e.resolver_ruta("/tareas/-9"), "/tareas/-9");
        let d = e.resolver_referencias(&json!({ "carpetaId": -4, "dependeDeId": -2 }));
        assert_eq!(d, json!({ "carpetaId": 40, "dependeDeId": 57 }));
    }

    #[test]
    fn pendientes_oculta_lo_completado_sin_red() {
        let mut e = Estado::default();
        e.guardar_respuesta(
            "/tareas/pendientes?limite=100",
            &json!({ "datos": [{ "id": 1, "titulo": "a", "estado": "pendiente" }], "totalElementos": 1 }),
        );
        encolar(
            &mut e,
            "PUT",
            "/tareas/1",
            json!({ "estado": "completada" }),
        )
        .unwrap();
        let r = e.leer("/tareas/pendientes?limite=100").unwrap();
        assert!(r["datos"].as_array().unwrap().is_empty());
    }

    #[test]
    fn decodifica_parametros() {
        assert_eq!(decodificar_param("dise%C3%B1o%20web"), "diseño web");
    }
}
