//! Lógica pura y tipos auxiliares para la vista de notas.

use std::collections::HashSet;

use gpui_kit::SharedString;
use gpui_kit::component::select::SelectItem;
use serde::Deserialize;
use serde_json::json;

use crate::modelos::{Carpeta, Nota, NotaIndice};

/// De quién son las notas que muestra la vista. Una nota compartida siempre es de un proyecto
/// (RN-33).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ambito {
    Personal,
    Proyecto {
        organizacion_id: i64,
        proyecto_id: i64,
    },
}

impl Ambito {
    pub fn de(nota: &Nota) -> Option<Self> {
        match (nota.organizacion_id, nota.proyecto_id) {
            (_, None) => Some(Self::Personal),
            (Some(organizacion_id), Some(proyecto_id)) => Some(Self::Proyecto {
                organizacion_id,
                proyecto_id,
            }),
            (None, Some(_)) => None,
        }
    }

    pub fn proyecto_id(self) -> Option<i64> {
        match self {
            Self::Personal => None,
            Self::Proyecto { proyecto_id, .. } => Some(proyecto_id),
        }
    }

    /// Añade `proyectoId` a una ruta de notas o carpetas.
    pub fn filtrar(self, ruta: &str) -> String {
        match self.proyecto_id() {
            None => ruta.to_string(),
            Some(id) => {
                let union = if ruta.contains('?') { '&' } else { '?' };
                format!("{ruta}{union}proyectoId={id}")
            }
        }
    }

    /// Los tags de una nota de proyecto son los de su organización (RN-60).
    pub fn ruta_tags(self) -> String {
        match self {
            Self::Personal => "/tags?limite=100".into(),
            Self::Proyecto {
                organizacion_id, ..
            } => format!("/organizaciones/{organizacion_id}/tags?limite=100"),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Permiso {
    pub recurso: String,
    pub accion: String,
}

/// Permisos globales sobre notas (`GET /api/permisos/mios`), como `usePermisos` de la web.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum Permisos {
    /// Cargando: no se enseña ninguna acción.
    #[default]
    Desconocidos,
    /// Sin módulo de autorización, o sin red y sin copia (decide el backend al sincronizar).
    Todos,
    Notas(Vec<String>),
}

impl Permisos {
    pub fn de_lista(lista: Vec<Permiso>) -> Self {
        Self::Notas(
            lista
                .into_iter()
                .filter(|p| p.recurso == "notas")
                .map(|p| p.accion)
                .collect(),
        )
    }

    /// Si se ofrece la acción (`crear`, `actualizar`, `eliminar`).
    pub fn puede(&self, accion: &str) -> bool {
        match self {
            Self::Desconocidos => false,
            Self::Todos => true,
            Self::Notas(acciones) => acciones.iter().any(|a| a == accion),
        }
    }

    /// Se sabe que no puede: para atajos y comandos, que no esperan a la carga.
    pub fn niega(&self, accion: &str) -> bool {
        matches!(self, Self::Notas(_)) && !self.puede(accion)
    }
}

/// Opción del selector de carpetas (incluye la opción nula inicial).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpcionCarpeta {
    pub id: Option<i64>,
    pub etiqueta: SharedString,
}

impl SelectItem for OpcionCarpeta {
    type Value = Option<i64>;

    fn title(&self) -> SharedString {
        self.etiqueta.clone()
    }

    fn value(&self) -> &Self::Value {
        &self.id
    }
}

/// Recorrido en profundidad por `padre_id` con nivel de sangría para mostrar el árbol.
/// Resiste ciclos (profundidad máxima 50) y añade al final las carpetas huérfanas.
pub fn carpetas_en_arbol(carpetas: &[Carpeta]) -> Vec<(&Carpeta, usize)> {
    fn visitar<'a>(
        carpetas: &'a [Carpeta],
        padre_id: Option<i64>,
        nivel: usize,
        visitadas: &mut HashSet<i64>,
        salida: &mut Vec<(&'a Carpeta, usize)>,
    ) {
        for c in carpetas.iter().filter(|c| c.padre_id == padre_id) {
            if !visitadas.insert(c.id) {
                continue;
            }
            salida.push((c, nivel));
            if nivel < 50 {
                visitar(carpetas, Some(c.id), nivel + 1, visitadas, salida);
            }
        }
    }

    let mut visitadas = HashSet::with_capacity(carpetas.len());
    let mut salida = Vec::with_capacity(carpetas.len());
    visitar(carpetas, None, 0, &mut visitadas, &mut salida);
    for c in carpetas {
        if visitadas.insert(c.id) {
            salida.push((c, 0));
        }
    }
    salida
}

/// Carpetas desde la raíz hasta `id` (incluida); vacío en la raíz o si no existe.
pub fn cadena_de(id: Option<i64>, carpetas: &[Carpeta]) -> Vec<&Carpeta> {
    let mut cadena = vec![];
    let mut actual = id;
    // El límite corta un ciclo, imposible en datos sanos.
    while let Some(c) = actual.and_then(|id| carpetas.iter().find(|c| c.id == id))
        && cadena.len() < 100
    {
        cadena.push(c);
        actual = c.padre_id;
    }
    cadena.reverse();
    cadena
}

/// Una carpeta no puede entrar en sí misma ni en una descendiente.
pub fn carpeta_cabe_en(id: i64, destino: Option<i64>, carpetas: &[Carpeta]) -> bool {
    !cadena_de(destino, carpetas).iter().any(|c| c.id == id)
}

/// Subcarpetas (por nombre) y notas (fijadas primero y por título) que se ven al abrir
/// `carpeta_id`. Lo que está en una carpeta desconocida se ve en la raíz.
pub fn contenido_de<'a>(
    carpeta_id: Option<i64>,
    carpetas: &'a [Carpeta],
    notas: &'a [NotaIndice],
) -> (Vec<&'a Carpeta>, Vec<&'a NotaIndice>) {
    let conocidas: HashSet<i64> = carpetas.iter().map(|c| c.id).collect();
    let dentro = |padre: Option<i64>| padre.filter(|id| conocidas.contains(id)) == carpeta_id;
    let mut subcarpetas: Vec<_> = carpetas.iter().filter(|c| dentro(c.padre_id)).collect();
    subcarpetas.sort_by_cached_key(|c| c.nombre.to_lowercase());
    let mut notas: Vec<_> = notas.iter().filter(|n| dentro(n.carpeta_id)).collect();
    notas.sort_by_cached_key(|n| (!n.is_fijada, n.titulo.to_lowercase()));
    (subcarpetas, notas)
}

/// «Vacía», «1 elemento»… según las subcarpetas y notas directas de la carpeta.
pub fn etiqueta_elementos(id: i64, carpetas: &[Carpeta], notas: &[NotaIndice]) -> String {
    let total = carpetas.iter().filter(|c| c.padre_id == Some(id)).count()
        + notas.iter().filter(|n| n.carpeta_id == Some(id)).count();
    match total {
        0 => "Vacía".into(),
        1 => "1 elemento".into(),
        n => format!("{n} elementos"),
    }
}

/// Construye las opciones para el `Select` de carpetas con una opción inicial `None`.
pub fn opciones_carpeta(carpetas: &[Carpeta], texto_ninguna: &str) -> Vec<OpcionCarpeta> {
    let mut opciones = Vec::with_capacity(carpetas.len() + 1);
    opciones.push(OpcionCarpeta {
        id: None,
        etiqueta: texto_ninguna.to_string().into(),
    });
    for (c, nivel) in carpetas_en_arbol(carpetas) {
        let sangria = "   ".repeat(nivel);
        opciones.push(OpcionCarpeta {
            id: Some(c.id),
            etiqueta: format!("{sangria}{}", c.nombre).into(),
        });
    }
    opciones
}

/// Construye la ruta de `GET /api/notas` con búsqueda, tag y carpeta activos.
pub fn ruta_listado(busqueda: &str, tag_id: Option<i64>, carpeta_id: Option<i64>) -> String {
    let mut ruta = "/notas?limite=100".to_string();
    let limpia = busqueda.trim();
    if !limpia.is_empty() {
        ruta.push_str(&format!("&busqueda={}", crate::api::codificar(limpia)));
    }
    if let Some(id) = tag_id {
        ruta.push_str(&format!("&tagId={id}"));
    }
    if let Some(id) = carpeta_id {
        ruta.push_str(&format!("&carpetaId={id}"));
    }
    ruta
}

/// Valida y normaliza el título de una nota antes de enviarla al backend.
pub fn validar_titulo(titulo: &str) -> Result<String, &'static str> {
    let limpio = titulo.trim();
    if limpio.is_empty() {
        Err("El título es obligatorio.")
    } else {
        Ok(limpio.to_string())
    }
}

/// Cuerpo JSON para `POST /api/notas`.
pub fn construir_cuerpo_crear(
    titulo: &str,
    contenido: &str,
    carpeta_id: Option<i64>,
    tag_ids: &[i64],
) -> serde_json::Value {
    json!({
        "titulo": titulo,
        "contenido": contenido,
        "carpetaId": carpeta_id,
        "tagIds": tag_ids,
    })
}

/// Cuerpo JSON para `PUT /api/notas/{id}`, preservando el color existente.
pub fn construir_cuerpo_actualizar(
    titulo: &str,
    contenido: &str,
    color: Option<&str>,
    carpeta_id: Option<i64>,
    tag_ids: &[i64],
) -> serde_json::Value {
    json!({
        "titulo": titulo,
        "contenido": contenido,
        "color": color,
        "carpetaId": carpeta_id,
        "tagIds": tag_ids,
    })
}

/// Si el formulario difiere de la nota que se edita. `None`: se está creando, y solo cuenta lo
/// escrito (la carpeta viene puesta).
pub fn hay_cambios(
    titulo: &str,
    contenido: &str,
    carpeta_id: Option<i64>,
    tag_ids: &[i64],
    nota: Option<&Nota>,
) -> bool {
    let Some(n) = nota else {
        return !titulo.trim().is_empty() || !contenido.trim().is_empty() || !tag_ids.is_empty();
    };
    let tags = |ids: &[i64]| ids.iter().copied().collect::<HashSet<_>>();
    titulo != n.titulo
        || contenido != n.contenido
        || carpeta_id != n.carpeta_id
        || tags(tag_ids) != tags(&n.tag_ids)
}

/// Ordena fijadas primero y luego por fecha de actualización descendente.
pub fn ordenar_notas(notas: &mut [Nota]) {
    notas.sort_by(|a, b| {
        b.is_fijada
            .cmp(&a.is_fijada)
            .then_with(|| b.updated_at.cmp(&a.updated_at))
            .then_with(|| b.id.cmp(&a.id))
    });
}

/// Extrae `YYYY-MM-DD` de una marca ISO-8601 para mostrarla en la lista y cabecera.
pub fn formatear_fecha(iso: &str) -> &str {
    iso.split('T').next().unwrap_or(iso)
}

/// Resume carpeta (si aplica) y primera vista del contenido en una línea para la fila.
pub fn extracto_nota(contenido: &str, carpeta: Option<&str>) -> Option<String> {
    let extracto: String = contenido.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut partes = Vec::with_capacity(2);
    if let Some(nombre) = carpeta.map(str::trim).filter(|s| !s.is_empty()) {
        partes.push(nombre.to_string());
    }
    if !extracto.is_empty() {
        partes.push(extracto);
    }
    if partes.is_empty() {
        None
    } else {
        Some(partes.join(" · "))
    }
}

/// Indica si la nota cumple los filtros activos de tag y carpeta.
pub fn nota_coincide_filtros(nota: &Nota, tag_id: Option<i64>, carpeta_id: Option<i64>) -> bool {
    let coincide_tag = tag_id.is_none_or(|id| nota.tag_ids.contains(&id));
    let coincide_carpeta = carpeta_id.is_none_or(|id| nota.carpeta_id == Some(id));
    coincide_tag && coincide_carpeta
}

#[cfg(test)]
mod tests {
    use super::*;

    fn carpeta(id: i64, nombre: &str, padre_id: Option<i64>) -> Carpeta {
        Carpeta {
            id,
            nombre: nombre.into(),
            padre_id,
        }
    }

    #[test]
    fn el_ambito_filtra_rutas_y_reconoce_sus_notas() {
        let proyecto = Ambito::Proyecto {
            organizacion_id: 4,
            proyecto_id: 3,
        };
        assert_eq!(Ambito::Personal.filtrar("/carpetas"), "/carpetas");
        assert_eq!(proyecto.filtrar("/carpetas"), "/carpetas?proyectoId=3");
        assert_eq!(
            proyecto.filtrar("/notas?limite=100"),
            "/notas?limite=100&proyectoId=3"
        );
        assert_eq!(proyecto.ruta_tags(), "/organizaciones/4/tags?limite=100");
        let nota = Nota {
            organizacion_id: Some(4),
            proyecto_id: Some(3),
            ..Nota::default()
        };
        assert_eq!(Ambito::de(&nota), Some(proyecto));
        assert_eq!(Ambito::de(&Nota::default()), Some(Ambito::Personal));
    }

    #[test]
    fn los_permisos_solo_miran_los_de_notas() {
        let p = Permisos::de_lista(vec![
            Permiso {
                recurso: "notas".into(),
                accion: "crear".into(),
            },
            Permiso {
                recurso: "tareas".into(),
                accion: "eliminar".into(),
            },
        ]);
        assert!(p.puede("crear") && !p.puede("eliminar") && p.niega("eliminar"));
        let cargando = Permisos::Desconocidos;
        assert!(!cargando.puede("crear") && !cargando.niega("crear"));
    }

    #[test]
    fn formatea_fecha_iso() {
        assert_eq!(formatear_fecha("2026-10-28T10:00:00Z"), "2026-10-28");
        assert_eq!(formatear_fecha("2026-10-28"), "2026-10-28");
    }

    #[test]
    fn ordena_fijadas_arriba_y_recientes_primero() {
        let mut notas = vec![
            Nota {
                id: 1,
                titulo: "Antigua".into(),
                contenido: String::new(),
                is_fijada: false,
                updated_at: "2026-10-01T10:00:00Z".into(),
                ..Default::default()
            },
            Nota {
                id: 2,
                titulo: "Fijada vieja".into(),
                contenido: String::new(),
                is_fijada: true,
                updated_at: "2026-09-01T10:00:00Z".into(),
                ..Default::default()
            },
            Nota {
                id: 3,
                titulo: "Reciente".into(),
                contenido: String::new(),
                is_fijada: false,
                updated_at: "2026-10-20T10:00:00Z".into(),
                ..Default::default()
            },
        ];
        ordenar_notas(&mut notas);
        let ids: Vec<_> = notas.iter().map(|n| n.id).collect();
        assert_eq!(ids, vec![2, 3, 1]);
    }

    #[test]
    fn carpetas_en_arbol_anida_y_resiste_ciclos_y_huerfanas() {
        let carpetas = vec![
            carpeta(1, "Trabajo", None),
            carpeta(2, "Proyectos", Some(1)),
            carpeta(3, "Personal", None),
            carpeta(4, "Ciclo A", Some(5)),
            carpeta(5, "Ciclo B", Some(4)),
            carpeta(6, "Huérfana", Some(999)),
        ];
        let arbol: Vec<_> = carpetas_en_arbol(&carpetas)
            .into_iter()
            .map(|(c, nivel)| (c.id, nivel))
            .collect();
        assert_eq!(arbol, vec![(1, 0), (2, 1), (3, 0), (4, 0), (5, 0), (6, 0)]);
    }

    fn indice(id: i64, titulo: &str, carpeta_id: Option<i64>, is_fijada: bool) -> NotaIndice {
        NotaIndice {
            id,
            titulo: titulo.into(),
            is_fijada,
            updated_at: String::new(),
            carpeta_id,
        }
    }

    #[test]
    fn hay_cambios_al_editar_compara_cada_campo() {
        let n = Nota {
            titulo: "T".into(),
            contenido: "c".into(),
            carpeta_id: Some(1),
            tag_ids: vec![1, 2],
            ..Nota::default()
        };
        let n = Some(&n);
        assert!(
            !hay_cambios("T", "c", Some(1), &[2, 1], n),
            "el orden de tags da igual"
        );
        assert!(hay_cambios("T2", "c", Some(1), &[1, 2], n));
        assert!(hay_cambios("T", "", Some(1), &[1, 2], n));
        assert!(hay_cambios("T", "c", None, &[1, 2], n));
        assert!(hay_cambios("T", "c", Some(1), &[1], n));
    }

    #[test]
    fn hay_cambios_al_crear_solo_si_se_escribio_algo() {
        assert!(!hay_cambios(" ", "", Some(1), &[], None));
        assert!(hay_cambios("T", "", None, &[], None));
        assert!(hay_cambios("", "c", None, &[], None));
        assert!(hay_cambios("", "", None, &[3], None));
    }

    #[test]
    fn cadena_de_va_de_la_raiz_a_la_carpeta_y_corta_ciclos() {
        let carpetas = vec![
            carpeta(1, "Trabajo", None),
            carpeta(2, "Proyectos", Some(1)),
            carpeta(4, "Ciclo A", Some(5)),
            carpeta(5, "Ciclo B", Some(4)),
        ];
        let ids = |id| -> Vec<i64> { cadena_de(id, &carpetas).iter().map(|c| c.id).collect() };
        assert_eq!(ids(Some(2)), [1, 2]);
        assert!(ids(None).is_empty() && ids(Some(99)).is_empty());
        assert_eq!(ids(Some(4)).len(), 100);
    }

    #[test]
    fn una_carpeta_no_cabe_en_si_misma_ni_en_sus_descendientes() {
        let carpetas = vec![
            carpeta(1, "a", None),
            carpeta(2, "b", Some(1)),
            carpeta(3, "c", Some(2)),
            carpeta(4, "d", None),
        ];
        assert!(!carpeta_cabe_en(1, Some(1), &carpetas));
        assert!(!carpeta_cabe_en(1, Some(3), &carpetas));
        assert!(carpeta_cabe_en(1, Some(4), &carpetas));
        assert!(carpeta_cabe_en(3, Some(1), &carpetas));
        assert!(carpeta_cabe_en(3, None, &carpetas));
    }

    #[test]
    fn contenido_de_ordena_y_lleva_lo_huerfano_a_la_raiz() {
        let carpetas = vec![
            carpeta(1, "viajes", None),
            carpeta(2, "Casa", None),
            carpeta(3, "Sub", Some(1)),
            carpeta(4, "Huérfana", Some(99)),
        ];
        let notas = vec![
            indice(1, "b", None, false),
            indice(2, "A", None, false),
            indice(3, "z", None, true),
            indice(4, "dentro", Some(1), false),
            indice(5, "c huérfana", Some(99), false),
        ];
        let (c, n) = contenido_de(None, &carpetas, &notas);
        assert_eq!(c.iter().map(|c| c.id).collect::<Vec<_>>(), [2, 4, 1]);
        assert_eq!(n.iter().map(|n| n.id).collect::<Vec<_>>(), [3, 2, 1, 5]);
        let (c, n) = contenido_de(Some(1), &carpetas, &notas);
        assert_eq!((c.len(), n.len()), (1, 1));
        assert_eq!(etiqueta_elementos(1, &carpetas, &notas), "2 elementos");
        assert_eq!(etiqueta_elementos(3, &carpetas, &notas), "Vacía");
    }

    #[test]
    fn opciones_carpeta_incluye_texto_ninguna_y_sangria() {
        let carpetas = vec![carpeta(1, "Raíz", None), carpeta(2, "Sub", Some(1))];
        let ops = opciones_carpeta(&carpetas, "Sin carpeta");
        assert_eq!(ops.len(), 3);
        assert_eq!(ops[0].id, None);
        assert_eq!(ops[0].etiqueta.as_ref(), "Sin carpeta");
        assert_eq!(ops[1].id, Some(1));
        assert_eq!(ops[1].etiqueta.as_ref(), "Raíz");
        assert_eq!(ops[2].id, Some(2));
        assert_eq!(ops[2].etiqueta.as_ref(), "   Sub");
    }

    #[test]
    fn ruta_listado_construye_query_con_filtros() {
        assert_eq!(ruta_listado("  ", None, None), "/notas?limite=100");
        assert_eq!(
            ruta_listado("diseño & notas", Some(7), Some(3)),
            "/notas?limite=100&busqueda=dise%C3%B1o%20%26%20notas&tagId=7&carpetaId=3"
        );
    }

    #[test]
    fn extracto_nota_combina_carpeta_y_contenido() {
        assert_eq!(extracto_nota("  \n ", None), None);
        assert_eq!(
            extracto_nota("Primera   línea\nsegunda", Some("Trabajo")),
            Some("Trabajo · Primera línea segunda".into())
        );
        assert_eq!(extracto_nota("Solo texto", None), Some("Solo texto".into()));
        assert_eq!(extracto_nota("", Some("Personal")), Some("Personal".into()));
    }

    #[test]
    fn validar_titulo_rechaza_vacio_y_recorta() {
        assert!(validar_titulo("   ").is_err());
        assert_eq!(validar_titulo("  Apuntes  "), Ok("Apuntes".into()));
    }

    #[test]
    fn construir_cuerpos_incluye_carpeta_y_tags() {
        let crear = construir_cuerpo_crear("Título", "Texto", Some(4), &[1, 2]);
        assert_eq!(
            crear,
            json!({
                "titulo": "Título",
                "contenido": "Texto",
                "carpetaId": 4,
                "tagIds": [1, 2],
            })
        );
        let actualizar = construir_cuerpo_actualizar("Título", "Texto", Some("#f59e0b"), None, &[]);
        assert_eq!(
            actualizar,
            json!({
                "titulo": "Título",
                "contenido": "Texto",
                "color": "#f59e0b",
                "carpetaId": null,
                "tagIds": [],
            })
        );
    }

    #[test]
    fn nota_coincide_filtros_evalua_tag_y_carpeta() {
        let nota = Nota {
            id: 1,
            carpeta_id: Some(5),
            tag_ids: vec![10, 20],
            ..Default::default()
        };
        assert!(nota_coincide_filtros(&nota, None, None));
        assert!(nota_coincide_filtros(&nota, Some(10), Some(5)));
        assert!(!nota_coincide_filtros(&nota, Some(30), Some(5)));
        assert!(!nota_coincide_filtros(&nota, Some(10), Some(6)));
    }
}
