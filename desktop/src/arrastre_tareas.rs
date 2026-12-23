//! Arrastrar tareas en el tablero, el calendario y la línea de tiempo: reglas (las de la web),
//! cálculo de fechas y guardado optimista con vuelta atrás.

use gpui_kit::component::notification::Notification;
use gpui_kit::component::*;
use gpui_kit::*;
use serde_json::{Value, json};

use crate::calendario::FechaCivil;
use crate::modelos::{EstadoTarea, Tarea};

/// Lo que se lleva el puntero desde una tarjeta del tablero o una tarea del calendario.
#[derive(Clone)]
pub struct TareaArrastrada(pub Tarea);

impl Render for TareaArrastrada {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .max_w(px(260.))
            .px_3()
            .py_1p5()
            .rounded(cx.theme().radius)
            .border_1()
            .border_color(cx.theme().drag_border)
            .bg(cx.theme().background)
            .text_sm()
            .truncate()
            .child(self.0.titulo.clone())
    }
}

/// Por qué `t` no puede pasar a `destino`, o `None` (`motivoNoMover` de la web). Completar sin
/// ser revisor se permite: el backend la deja «En revisión».
pub fn motivo_no_mover(t: &Tarea, destino: EstadoTarea, yo: Option<i64>) -> Option<String> {
    if t.estado == destino {
        return None;
    }
    if destino == EstadoTarea::EnRevision && !t.tiene_revision() {
        return Some("Solo las tareas de equipo o proyecto pasan por revisión".into());
    }
    if t.estado == EstadoTarea::EnRevision && !es_revisor(t, yo) {
        return Some("Solo su revisor la saca de revisión".into());
    }
    if t.bloqueada && matches!(destino, EstadoTarea::EnProgreso | EstadoTarea::Completada) {
        let faltan = t
            .dependencias
            .iter()
            .filter(|d| !matches!(d.estado, EstadoTarea::Completada | EstadoTarea::Cancelada))
            .count();
        let tareas = if faltan == 1 { "tarea" } else { "tareas" };
        return Some(format!("Bloqueada por {faltan} {tareas}"));
    }
    None
}

fn es_revisor(t: &Tarea, yo: Option<i64>) -> bool {
    yo.is_some_and(|yo| t.revisor_ids.contains(&yo))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Extremo {
    Ambos,
    Inicio,
    Fin,
}

/// Fechas (inicio, vencimiento) tras arrastrar `dias`, como `desplazarFechas` de la web: «Ambos»
/// mueve las que tenga; «Inicio» o «Fin» estiran ese extremo sin pasar del otro.
pub fn desplazar_fechas(
    t: &Tarea,
    dias: i64,
    extremo: Extremo,
) -> Option<(Option<String>, Option<String>)> {
    let leer = |f: &Option<String>| f.as_deref().and_then(FechaCivil::parsear);
    let (inicio, vence) = (leer(&t.fecha_inicio), leer(&t.fecha_vencimiento));
    let (desde, hasta) = (inicio.or(vence)?, vence.or(inicio)?);
    let sumar = |f: FechaCivil| FechaCivil::desde_dias_epoch(f.dias_desde_epoch() + dias);
    let texto = |f: Option<FechaCivil>| f.map(FechaCivil::formatear);
    Some(match extremo {
        Extremo::Ambos => (texto(inicio.map(sumar)), texto(vence.map(sumar))),
        Extremo::Inicio => (
            texto(Some(sumar(desde).min(hasta))),
            t.fecha_vencimiento.clone(),
        ),
        Extremo::Fin => (t.fecha_inicio.clone(), texto(Some(sumar(hasta).max(desde)))),
    })
}

#[derive(Debug, Clone, PartialEq)]
pub enum Cambio {
    Estado(EstadoTarea),
    Fechas(Option<String>, Option<String>),
}

impl Cambio {
    /// Lo que se ve mientras se guarda: completar sin ser revisor la deja «En revisión».
    fn optimista(&self, t: &Tarea, yo: Option<i64>) -> Self {
        match self {
            Self::Estado(EstadoTarea::Completada) if t.tiene_revision() && !es_revisor(t, yo) => {
                Self::Estado(EstadoTarea::EnRevision)
            }
            otro => otro.clone(),
        }
    }

    /// Los valores que tiene `t` en los campos que este cambio toca.
    fn actual(&self, t: &Tarea) -> Self {
        match self {
            Self::Estado(_) => Self::Estado(t.estado),
            Self::Fechas(..) => Self::Fechas(t.fecha_inicio.clone(), t.fecha_vencimiento.clone()),
        }
    }

    fn aplicar(&self, t: &mut Tarea) {
        match self {
            Self::Estado(e) => t.estado = *e,
            Self::Fechas(inicio, vence) => {
                t.fecha_inicio.clone_from(inicio);
                t.fecha_vencimiento.clone_from(vence);
            }
        }
    }

    fn cuerpo(&self) -> Value {
        match self {
            Self::Estado(e) => json!({ "estado": e.api() }),
            Self::Fechas(inicio, vence) => {
                json!({ "fechaInicio": inicio, "fechaVencimiento": vence })
            }
        }
    }
}

/// Cambios soltados que aún se están guardando: una recarga no debe pisarlos.
#[derive(Default, Clone)]
pub struct EnVuelo {
    siguiente: u64,
    cambios: Vec<(u64, i64, Cambio)>,
}

impl EnVuelo {
    fn agregar(&mut self, id: i64, cambio: Cambio) -> u64 {
        self.siguiente += 1;
        self.cambios.push((self.siguiente, id, cambio));
        self.siguiente
    }

    fn quitar(&mut self, turno: u64) {
        self.cambios.retain(|(n, ..)| *n != turno);
    }

    fn tiene(&self, id: i64) -> bool {
        self.cambios.iter().any(|(_, t, _)| *t == id)
    }

    /// Vuelve a pintar lo pendiente sobre una tarea recién leída.
    pub fn aplicar(&self, t: &mut Tarea) {
        for (_, id, cambio) in &self.cambios {
            if *id == t.id {
                cambio.aplicar(t);
            }
        }
    }
}

/// Vista en la que se pueden arrastrar tareas.
pub trait VistaArrastrable: Sized + 'static {
    fn en_vuelo(&mut self) -> &mut EnVuelo;
    fn tarea_local(&self, id: i64) -> Option<Tarea>;
    /// Aplica `f` a cada copia local de las tareas.
    fn modificar(&mut self, f: &mut dyn FnMut(&mut Tarea));
    /// Terminó de guardarse (bien o mal): hay que volver a leer, porque una lectura anterior al
    /// cambio puede llegar después.
    fn guardado(&mut self, bien: bool, window: &mut Window, cx: &mut Context<Self>);
}

/// Mueve la tarea a otro estado si las reglas lo permiten; si no, dice por qué.
pub fn mover_estado<V: VistaArrastrable>(
    vista: &mut V,
    id: i64,
    estado: EstadoTarea,
    window: &mut Window,
    cx: &mut Context<V>,
) {
    let Some(t) = vista.tarea_local(id) else {
        return;
    };
    match motivo_no_mover(&t, estado, crate::api(cx).usuario().map(|u| u.id)) {
        Some(motivo) => window.push_notification(Notification::error(motivo), cx),
        None => soltar(vista, id, Cambio::Estado(estado), window, cx),
    }
}

/// Pinta el cambio al momento y lo guarda; si falla, vuelve atrás. Sin cambio no hay petición.
pub fn soltar<V: VistaArrastrable>(
    vista: &mut V,
    id: i64,
    cambio: Cambio,
    window: &mut Window,
    cx: &mut Context<V>,
) {
    let Some(t) = vista.tarea_local(id) else {
        return;
    };
    let api = crate::api(cx);
    let optimista = cambio.optimista(&t, api.usuario().map(|u| u.id));
    let previo = cambio.actual(&t);
    if previo == cambio {
        return;
    }
    let turno = vista.en_vuelo().agregar(id, optimista.clone());
    vista.modificar(&mut |t| {
        if t.id == id {
            optimista.aplicar(t);
        }
    });
    cx.notify();

    cx.spawn_in(window, async move |this, cx| {
        let r = cx
            .background_spawn(
                async move { api.put::<Tarea>(&format!("/tareas/{id}"), cambio.cuerpo()) },
            )
            .await;
        this.update_in(cx, |this, window, cx| {
            this.en_vuelo().quitar(turno);
            let pendientes = this.en_vuelo().clone();
            let bien = r.is_ok();
            match r {
                Ok(servidor) => {
                    if !pendientes.tiene(id) {
                        this.modificar(&mut |t| {
                            if t.id == id {
                                *t = servidor.clone();
                            }
                        });
                    }
                }
                Err(e) => {
                    this.modificar(&mut |t| {
                        if t.id == id {
                            previo.aplicar(t);
                            pendientes.aplicar(t);
                        }
                    });
                    window.push_notification(Notification::error(e.mensaje), cx);
                }
            }
            this.guardado(bien, window, cx);
            cx.notify();
        })
        .ok();
    })
    .detach();
}

#[cfg(test)]
mod tests {
    use super::{Cambio, EnVuelo, Extremo, desplazar_fechas, motivo_no_mover};
    use crate::modelos::{EstadoTarea, Tarea};

    fn tarea(extra: serde_json::Value) -> Tarea {
        let mut base = serde_json::json!({
            "id": 1, "titulo": "t", "contenido": "", "estado": "pendiente", "prioridad": "media",
            "fechaInicio": null, "fechaVencimiento": null, "color": null,
            "organizacionId": null, "proyectoId": null, "subtareas": [], "bloqueada": false
        });
        for (k, v) in extra.as_object().unwrap() {
            base[k] = v.clone();
        }
        serde_json::from_value(base).unwrap()
    }

    #[test]
    fn aplica_las_restricciones_de_la_web() {
        use EstadoTarea::{Completada, EnProgreso, EnRevision, Pendiente};
        let suelta = tarea(serde_json::json!({}));
        assert!(motivo_no_mover(&suelta, EnRevision, Some(1)).is_some());
        assert!(motivo_no_mover(&suelta, Completada, Some(1)).is_none());

        let en_revision = tarea(serde_json::json!({
            "equipoId": 1, "estado": "en_revision", "revisorIds": [2]
        }));
        assert!(motivo_no_mover(&en_revision, Pendiente, Some(1)).is_some());
        assert!(motivo_no_mover(&en_revision, Completada, Some(2)).is_none());

        let bloqueada = tarea(serde_json::json!({
            "bloqueada": true,
            "dependencias": [{ "estado": "pendiente" }, { "estado": "completada" }]
        }));
        assert_eq!(
            motivo_no_mover(&bloqueada, EnProgreso, Some(1)).as_deref(),
            Some("Bloqueada por 1 tarea")
        );
        assert!(motivo_no_mover(&bloqueada, EstadoTarea::Cancelada, Some(1)).is_none());
    }

    #[test]
    fn desplaza_fechas_sin_cruzar_inicio_y_vencimiento() {
        let t = tarea(serde_json::json!({
            "fechaInicio": "2026-12-30", "fechaVencimiento": "2027-01-02"
        }));
        let f = |a: &str, b: &str| Some((Some(a.into()), Some(b.into())));
        assert_eq!(
            desplazar_fechas(&t, 2, Extremo::Ambos),
            f("2027-01-01", "2027-01-04")
        );
        assert_eq!(
            desplazar_fechas(&t, 9, Extremo::Inicio),
            f("2027-01-02", "2027-01-02")
        );
        assert_eq!(
            desplazar_fechas(&t, -9, Extremo::Fin),
            f("2026-12-30", "2026-12-30")
        );
        let solo_vence = tarea(serde_json::json!({ "fechaVencimiento": "2026-12-10" }));
        assert_eq!(
            desplazar_fechas(&solo_vence, 1, Extremo::Ambos),
            Some((None, Some("2026-12-11".into())))
        );
        assert_eq!(
            desplazar_fechas(&solo_vence, -3, Extremo::Inicio),
            f("2026-12-07", "2026-12-10")
        );
        assert_eq!(
            desplazar_fechas(&tarea(serde_json::json!({})), 1, Extremo::Ambos),
            None
        );
    }

    #[test]
    fn lo_pendiente_de_guardar_sobrevive_a_una_recarga() {
        let mut vuelo = EnVuelo::default();
        let turno = vuelo.agregar(1, Cambio::Estado(EstadoTarea::Completada));
        let mut leida = tarea(serde_json::json!({}));
        vuelo.aplicar(&mut leida);
        assert_eq!(leida.estado, EstadoTarea::Completada);
        vuelo.quitar(turno);
        assert!(!vuelo.tiene(1));
    }

    #[test]
    fn completar_sin_ser_revisor_se_ve_en_revision() {
        let t = tarea(serde_json::json!({ "proyectoId": 3, "revisorIds": [2] }));
        let pedido = Cambio::Estado(EstadoTarea::Completada);
        assert_eq!(
            pedido.optimista(&t, Some(1)),
            Cambio::Estado(EstadoTarea::EnRevision)
        );
        assert_eq!(pedido.optimista(&t, Some(2)), pedido);
    }
}
