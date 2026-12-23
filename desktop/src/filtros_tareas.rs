//! Filtros de Pendientes y de Tareas, como `BarraFiltrosPendientes` y `BarraFiltrosTareas` de la
//! web: su traducción a la query, el catálogo de organizaciones para elegirlos y el selector.

use gpui_kit::component::*;
use gpui_kit::component::{
    button::{Button, ButtonVariants as _},
    menu::{DropdownMenu as _, PopupMenuItem},
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;

use crate::api::Api;
use crate::calendario::FechaCivil;
use crate::modelos::{Equipo, EstadoTarea, Organizacion, Pagina, Prioridad, Proyecto, Tag};

/// shortcut: las 10 organizaciones más recientes, como la web; paginar si se queda corto.
const LIMITE_ORGS: usize = 10;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Destino {
    Organizacion(i64),
    Equipo { org: i64, id: i64 },
    Proyecto { org: i64, id: i64 },
}

impl Destino {
    pub fn organizacion(self) -> i64 {
        match self {
            Self::Organizacion(org) | Self::Equipo { org, .. } | Self::Proyecto { org, .. } => org,
        }
    }

    fn tipo(self) -> Tipo {
        match self {
            Self::Organizacion(_) => Tipo::Organizacion,
            Self::Equipo { .. } => Tipo::Equipo,
            Self::Proyecto { .. } => Tipo::Proyecto,
        }
    }

    pub fn parametro(self) -> String {
        match self {
            Self::Organizacion(id) => format!("organizacionId={id}"),
            Self::Equipo { id, .. } => format!("equipoId={id}"),
            Self::Proyecto { id, .. } => format!("proyectoId={id}"),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Vencimiento {
    Vencidas,
    Hoy,
    Semana,
    Rango,
    SinFecha,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tipo {
    Personal,
    Organizacion,
    Equipo,
    Proyecto,
}

impl Tipo {
    const TODOS: [(Self, &'static str, &'static str); 4] = [
        (Self::Personal, "Personal", "personal"),
        (Self::Organizacion, "Organización", "organizacion"),
        (Self::Equipo, "Equipo", "equipo"),
        (Self::Proyecto, "Proyecto", "proyecto"),
    ];
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct FiltrosPendientes {
    pub vencimiento: Option<Vencimiento>,
    pub desde: Option<FechaCivil>,
    pub hasta: Option<FechaCivil>,
    tipo: Option<Tipo>,
    destino: Option<Destino>,
    prioridad: Option<Prioridad>,
    estado: Option<EstadoTarea>,
    tag_id: Option<i64>,
}

impl FiltrosPendientes {
    /// Cuántos filtros hay puestos; un rango sin ninguna fecha no cuenta.
    pub fn activos(&self) -> usize {
        let vencimiento = match self.vencimiento {
            Some(Vencimiento::Rango) => self.desde.is_some() || self.hasta.is_some(),
            v => v.is_some(),
        };
        [
            vencimiento,
            self.tipo.is_some(),
            self.destino.is_some(),
            self.prioridad.is_some(),
            self.estado.is_some(),
            self.tag_id.is_some(),
        ]
        .into_iter()
        .filter(|activo| *activo)
        .count()
    }

    /// Lo que se añade a la query de `/tareas/pendientes` (empieza por `&`).
    pub fn parametros(&self, hoy: FechaCivil) -> String {
        let mut q = String::new();
        let dia = |d: i64| FechaCivil::desde_dias_epoch(d);
        let (desde, hasta) = match self.vencimiento {
            Some(Vencimiento::Vencidas) => (None, Some(dia(hoy.dias_desde_epoch() - 1))),
            Some(Vencimiento::Hoy) => (Some(hoy), Some(hoy)),
            Some(Vencimiento::Semana) => {
                let lunes = hoy.dias_desde_epoch() - hoy.dia_semana_lunes0() as i64;
                (Some(dia(lunes)), Some(dia(lunes + 6)))
            }
            Some(Vencimiento::Rango) => match (self.desde, self.hasta) {
                // Un rango invertido sería un 400: se queda en el día inicial.
                (Some(d), Some(h)) if d > h => (Some(d), Some(d)),
                rango => rango,
            },
            _ => (None, None),
        };
        if let Some(d) = desde {
            q.push_str(&format!("&venceDesde={}", d.formatear()));
        }
        if let Some(h) = hasta {
            q.push_str(&format!("&venceHasta={}", h.formatear()));
        }
        if self.vencimiento == Some(Vencimiento::SinFecha) {
            q.push_str("&sinFecha=true");
        }
        if let Some((_, _, api)) = Tipo::TODOS.iter().find(|t| Some(t.0) == self.tipo) {
            q.push_str(&format!("&tipo={api}"));
        }
        if let Some(d) = self.destino {
            q.push_str(&format!("&{}", d.parametro()));
        }
        if let Some(p) = self.prioridad {
            q.push_str(&format!("&prioridad={}", p.api()));
        }
        if let Some(e) = self.estado {
            q.push_str(&format!("&estado={}", e.api()));
        }
        if let Some(t) = self.tag_id {
            q.push_str(&format!("&tagId={t}"));
        }
        q
    }

    pub fn cambiar_vencimiento(&mut self, v: Option<Vencimiento>) {
        self.vencimiento = v;
        if v != Some(Vencimiento::Rango) {
            (self.desde, self.hasta) = (None, None);
        }
    }

    fn cambiar_tipo(&mut self, tipo: Option<Tipo>) {
        self.tipo = tipo;
        if let Some(tipo) = tipo {
            if self.destino.is_some_and(|d| d.tipo() != tipo) {
                self.destino = None;
            }
            if tipo == Tipo::Personal {
                self.tag_id = None;
            }
        }
    }

    fn cambiar_destino(&mut self, destino: Option<Destino>) {
        self.destino = destino;
        if destino.is_some_and(|d| self.tipo.is_some_and(|t| t != d.tipo())) {
            self.tipo = None;
        }
        self.tag_id = None;
    }
}

/// Una organización con lo que se puede elegir en los filtros.
pub struct OrgCatalogo {
    pub id: i64,
    pub nombre: String,
    /// Solo aquellos cuyas tareas ve (RN-23), como `useDestinosTareas`.
    pub equipos: Vec<Equipo>,
    pub proyectos: Vec<Proyecto>,
    pub tags: Vec<Tag>,
}

#[derive(Default)]
pub struct Catalogo {
    pub tags: Vec<Tag>,
    pub organizaciones: Vec<OrgCatalogo>,
}

impl Catalogo {
    /// Bloqueante. Lo que no cargue simplemente no se ofrece.
    pub fn cargar(api: &Api) -> Self {
        let tags = |ruta: String| {
            api.get::<Pagina<Tag>>(&ruta)
                .map(|p| p.datos)
                .unwrap_or_default()
        };
        let yo = api.usuario().map(|u| u.id);
        let organizaciones = api
            .get::<Pagina<Organizacion>>(&format!(
                "/organizaciones?limite={LIMITE_ORGS}&orden=recientes"
            ))
            .map(|p| p.datos)
            .unwrap_or_default()
            .into_iter()
            .map(|o| {
                let asigna_todo = api
                    .get::<Organizacion>(&format!("/organizaciones/{}", o.id))
                    .is_ok_and(|o| o.puede("tareas:asignar"));
                let mut equipos = api
                    .get::<Vec<Equipo>>(&format!("/organizaciones/{}/equipos", o.id))
                    .unwrap_or_default();
                let soy = |e: &Equipo| e.miembros.iter().any(|m| Some(m.usuario_id) == yo);
                equipos.retain(|e| asigna_todo || soy(e));
                let mut proyectos = api
                    .get::<Vec<Proyecto>>(&format!("/organizaciones/{}/proyectos", o.id))
                    .unwrap_or_default();
                proyectos.retain(|p| {
                    yo.is_some_and(|yo| p.integrante_ids.contains(&yo))
                        || equipos.iter().any(|e| p.equipo_ids.contains(&e.id))
                });
                OrgCatalogo {
                    tags: tags(format!("/organizaciones/{}/tags?limite=100", o.id)),
                    id: o.id,
                    nombre: o.nombre,
                    equipos,
                    proyectos,
                }
            })
            .collect();
        Self {
            tags: tags("/tags?limite=100".into()),
            organizaciones,
        }
    }

    pub fn organizacion(&self, id: i64) -> Option<&OrgCatalogo> {
        self.organizaciones.iter().find(|o| o.id == id)
    }

    /// Opciones de un selector de destino, agrupadas por organización.
    pub fn destinos<T: Clone>(
        &self,
        tipo: Option<Tipo>,
        valor: impl Fn(Destino) -> T,
    ) -> Vec<Opcion<T>> {
        let ver = |t: Tipo| tipo.is_none_or(|x| x == t);
        let mut opciones = vec![];
        for o in &self.organizaciones {
            let org = o.id;
            let mut grupo = vec![];
            if ver(Tipo::Organizacion) {
                grupo.push(Opcion::Valor(
                    format!("{} · organización", o.nombre).into(),
                    valor(Destino::Organizacion(org)),
                ));
            }
            if ver(Tipo::Equipo) {
                grupo.extend(o.equipos.iter().map(|e| {
                    Opcion::Valor(
                        format!("Equipo · {}", e.nombre).into(),
                        valor(Destino::Equipo { org, id: e.id }),
                    )
                }));
            }
            if ver(Tipo::Proyecto) {
                grupo.extend(o.proyectos.iter().map(|p| {
                    Opcion::Valor(
                        format!("Proyecto · {}", p.nombre).into(),
                        valor(Destino::Proyecto { org, id: p.id }),
                    )
                }));
            }
            if !grupo.is_empty() {
                opciones.push(Opcion::Titulo(o.nombre.clone().into()));
                opciones.extend(grupo);
            }
        }
        opciones
    }
}

#[derive(Clone)]
pub enum Opcion<T> {
    Titulo(SharedString),
    Valor(SharedString, T),
}

/// Botón con menú: muestra la opción elegida y llama a `al_elegir` con la nueva.
pub fn selector<V: 'static, T: Clone + PartialEq + 'static>(
    id: &'static str,
    opciones: Vec<Opcion<T>>,
    actual: &T,
    al_elegir: fn(&mut V, T, &mut Window, &mut Context<V>),
    cx: &mut Context<V>,
) -> impl IntoElement {
    let etiqueta = opciones
        .iter()
        .find_map(|o| match o {
            Opcion::Valor(texto, v) if v == actual => Some(texto.clone()),
            _ => None,
        })
        .unwrap_or_default();
    // La primera opción es «todos»: con otra elegida, el filtro se resalta.
    let activo = !matches!(opciones.first(), Some(Opcion::Valor(_, v)) if v == actual);
    let vista = cx.entity().downgrade();
    let actual = actual.clone();
    Button::new(id)
        .small()
        .when(activo, |b| b.secondary())
        .when(!activo, |b| b.outline())
        .label(etiqueta)
        .dropdown_caret(true)
        .dropdown_menu(move |menu, _, _| {
            opciones.iter().fold(
                menu.scrollable(true).max_h(px(420.)),
                |menu, opcion| match opcion {
                    Opcion::Titulo(texto) => menu.label(texto.clone()),
                    Opcion::Valor(texto, valor) => {
                        let (vista, valor) = (vista.clone(), valor.clone());
                        menu.item(
                            PopupMenuItem::new(texto.clone())
                                .checked(valor == actual)
                                .on_click(move |_, window, cx| {
                                    let valor = valor.clone();
                                    vista
                                        .update(cx, |v, cx| al_elegir(v, valor, window, cx))
                                        .ok();
                                }),
                        )
                    }
                },
            )
        })
}

fn opciones<T>(
    todos: &'static str,
    resto: impl IntoIterator<Item = (T, &'static str)>,
) -> Vec<Opcion<Option<T>>> {
    std::iter::once(Opcion::Valor(todos.into(), None))
        .chain(
            resto
                .into_iter()
                .map(|(v, texto)| Opcion::Valor(texto.into(), Some(v))),
        )
        .collect()
}

/// Los selectores de Pendientes (el rango de fechas y «Limpiar» los pone la vista).
pub fn selectores_pendientes<V: 'static>(
    filtros: &FiltrosPendientes,
    catalogo: &Catalogo,
    al_cambiar: fn(&mut V, Cambio, &mut Window, &mut Context<V>),
    cx: &mut Context<V>,
) -> Vec<AnyElement> {
    let vencimientos = opciones(
        "Todas las fechas",
        [
            (Vencimiento::Vencidas, "Vencidas"),
            (Vencimiento::Hoy, "Hoy"),
            (Vencimiento::Semana, "Esta semana"),
            (Vencimiento::Rango, "Rango personalizado"),
            (Vencimiento::SinFecha, "Sin fecha"),
        ],
    );
    let tipos = opciones(
        "Todos los tipos",
        Tipo::TODOS.map(|(t, texto, _)| (t, texto)),
    );
    let prioridades = opciones(
        "Todas las prioridades",
        Prioridad::TODAS.map(|p| (p, p.etiqueta())),
    );
    let estados = opciones(
        "Todos los estados",
        [EstadoTarea::Pendiente, EstadoTarea::EnProgreso].map(|e| (e, e.etiqueta())),
    );

    // Con un destino elegido, sus tags; si no, los personales y los de cada organización.
    let mut tags = vec![Opcion::Valor("Todos los tags".into(), None)];
    let mut grupo = |titulo: Option<SharedString>, lista: &[Tag]| {
        if !lista.is_empty() {
            tags.extend(titulo.map(Opcion::Titulo));
            tags.extend(
                lista
                    .iter()
                    .map(|t| Opcion::Valor(t.nombre.clone().into(), Some(t.id))),
            );
        }
    };
    match filtros.destino {
        Some(d) => {
            if let Some(o) = catalogo.organizacion(d.organizacion()) {
                grupo(None, &o.tags);
            }
        }
        None => {
            grupo(Some("Personales".into()), &catalogo.tags);
            if filtros.tipo != Some(Tipo::Personal) {
                for o in &catalogo.organizaciones {
                    grupo(Some(o.nombre.clone().into()), &o.tags);
                }
            }
        }
    }

    // Cada selector traduce su valor a un `Cambio`.
    let mut salida = vec![
        selector(
            "filtro-vencimiento",
            mapear(vencimientos, Cambio::Vencimiento),
            &Cambio::Vencimiento(filtros.vencimiento),
            al_cambiar,
            cx,
        )
        .into_any_element(),
        selector(
            "filtro-tipo",
            mapear(tipos, Cambio::Tipo),
            &Cambio::Tipo(filtros.tipo),
            al_cambiar,
            cx,
        )
        .into_any_element(),
        selector(
            "filtro-prioridad",
            mapear(prioridades, Cambio::Prioridad),
            &Cambio::Prioridad(filtros.prioridad),
            al_cambiar,
            cx,
        )
        .into_any_element(),
    ];
    if filtros.tipo != Some(Tipo::Personal) && !catalogo.organizaciones.is_empty() {
        let mut destinos = vec![Opcion::Valor(
            "Cualquier equipo o proyecto".into(),
            Cambio::Destino(None),
        )];
        destinos.extend(catalogo.destinos(filtros.tipo, |d| Cambio::Destino(Some(d))));
        salida.push(
            selector(
                "filtro-destino",
                destinos,
                &Cambio::Destino(filtros.destino),
                al_cambiar,
                cx,
            )
            .into_any_element(),
        );
    }
    salida.push(
        selector(
            "filtro-estado",
            mapear(estados, Cambio::Estado),
            &Cambio::Estado(filtros.estado),
            al_cambiar,
            cx,
        )
        .into_any_element(),
    );
    salida.push(
        selector(
            "filtro-tag",
            mapear(tags, Cambio::Tag),
            &Cambio::Tag(filtros.tag_id),
            al_cambiar,
            cx,
        )
        .into_any_element(),
    );
    salida
}

fn mapear<A, B>(opciones: Vec<Opcion<A>>, f: impl Fn(A) -> B) -> Vec<Opcion<B>> {
    opciones
        .into_iter()
        .map(|o| match o {
            Opcion::Titulo(t) => Opcion::Titulo(t),
            Opcion::Valor(t, v) => Opcion::Valor(t, f(v)),
        })
        .collect()
}

#[derive(Debug, Clone, PartialEq)]
pub enum Cambio {
    Vencimiento(Option<Vencimiento>),
    Tipo(Option<Tipo>),
    Prioridad(Option<Prioridad>),
    Destino(Option<Destino>),
    Estado(Option<EstadoTarea>),
    Tag(Option<i64>),
}

impl FiltrosPendientes {
    pub fn aplicar(&mut self, cambio: Cambio) {
        match cambio {
            Cambio::Vencimiento(v) => self.cambiar_vencimiento(v),
            Cambio::Tipo(t) => self.cambiar_tipo(t),
            Cambio::Prioridad(p) => self.prioridad = p,
            Cambio::Destino(d) => self.cambiar_destino(d),
            Cambio::Estado(e) => self.estado = e,
            Cambio::Tag(t) => self.tag_id = t,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Cambio, Destino, FechaCivil, FiltrosPendientes, Tipo, Vencimiento};

    fn dia(s: &str) -> FechaCivil {
        FechaCivil::parsear(s).unwrap()
    }

    #[test]
    fn traduce_el_vencimiento_como_la_web() {
        // Miércoles.
        let hoy = dia("2026-12-23");
        let q = |v| {
            let mut f = FiltrosPendientes::default();
            f.cambiar_vencimiento(Some(v));
            f.parametros(hoy)
        };
        assert_eq!(q(Vencimiento::Vencidas), "&venceHasta=2026-12-22");
        assert_eq!(
            q(Vencimiento::Hoy),
            "&venceDesde=2026-12-23&venceHasta=2026-12-23"
        );
        assert_eq!(
            q(Vencimiento::Semana),
            "&venceDesde=2026-12-21&venceHasta=2026-12-27"
        );
        assert_eq!(q(Vencimiento::SinFecha), "&sinFecha=true");
        assert_eq!(q(Vencimiento::Rango), "");
        let mut invertido = FiltrosPendientes::default();
        invertido.cambiar_vencimiento(Some(Vencimiento::Rango));
        assert_eq!(invertido.activos(), 0);
        invertido.desde = Some(dia("2026-12-30"));
        invertido.hasta = Some(dia("2026-12-01"));
        assert_eq!(
            invertido.parametros(hoy),
            "&venceDesde=2026-12-30&venceHasta=2026-12-30"
        );
        assert_eq!(invertido.activos(), 1);
    }

    #[test]
    fn tipo_destino_y_tag_se_mantienen_compatibles() {
        let mut f = FiltrosPendientes::default();
        let equipo = Destino::Equipo { org: 4, id: 1 };
        f.aplicar(Cambio::Destino(Some(equipo)));
        f.aplicar(Cambio::Tag(Some(9)));
        assert_eq!(f.parametros(dia("2026-12-23")), "&equipoId=1&tagId=9");
        f.aplicar(Cambio::Tipo(Some(Tipo::Personal)));
        assert_eq!(f.parametros(dia("2026-12-23")), "&tipo=personal");
        f.aplicar(Cambio::Destino(Some(equipo)));
        assert_eq!(f.parametros(dia("2026-12-23")), "&equipoId=1");
        assert_eq!(f.activos(), 1);
    }
}
