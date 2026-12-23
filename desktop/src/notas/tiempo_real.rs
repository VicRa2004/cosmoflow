//! Refresco silencioso de la lista (o cuadrícula) al cambiar las notas en el servidor, y de la
//! nota abierta en lectura que no venga en ella. Como en la web, el detalle abierto en el editor
//! no se vuelve a pedir: evita el eco del autoguardado.

use gpui_kit::*;

use super::{Ambito, ModoEditor, NotasView, ordenar_notas, ruta_listado};
use crate::api::ErrorApi;
use crate::eventos::{Recurso, al_cambiar};
use crate::modelos::{Carpeta, Nota, NotaIndice, Pagina, Tag};

pub(super) fn suscribir(window: &mut Window, cx: &mut Context<NotasView>) -> Subscription {
    Subscription::join(
        al_cambiar(Recurso::Notas, window, cx, refrescar),
        al_salir_del_editor(window, cx),
    )
}

/// Mientras se edita, el detalle conserva la versión de partida: al salir del editor se vuelve
/// a pedir, o «Cancelar» enseñaría una nota que ya cambió en el servidor. Vale también al
/// cancelar una nota nueva, que tapaba la seleccionada.
fn al_salir_del_editor(window: &mut Window, cx: &mut Context<NotasView>) -> Subscription {
    let mut editada = None;
    cx.observe_in(&cx.entity(), window, move |vista, _, window, cx| {
        let ahora = match vista.modo {
            ModoEditor::Editar(id) => Some(id),
            ModoEditor::Crear => vista.seleccion,
            ModoEditor::Lectura => None,
        };
        let antes = std::mem::replace(&mut editada, ahora);
        if let Some(id) = antes
            && ahora.is_none()
            && vista.seleccion == Some(id)
        {
            vista.traer_nota(id, window, cx);
        }
    })
}

fn refrescar(vista: &mut NotasView, window: &mut Window, cx: &mut Context<NotasView>) {
    // La carga o el guardado en curso ya traen lo nuevo.
    if vista.cargando || vista.guardando {
        return;
    }
    // Entre dos refrescos seguidos solo vale el último.
    vista.revision += 1;
    let revision = vista.revision;
    let seleccion = vista
        .seleccion
        .filter(|id| *id > 0 && vista.modo == ModoEditor::Lectura);
    let explorando = vista.explorando();
    let ambito = vista.ambito;
    let ruta = ambito.filtrar(&ruta_listado(
        &vista.ultima_busqueda,
        vista.filtro_tag,
        vista.filtro_carpeta,
    ));
    let api = crate::api(cx);
    cx.spawn_in(window, async move |this, cx| {
        let (notas, pedida, indice, tags, carpetas) = cx
            .background_spawn(async move {
                let notas = (!explorando).then(|| api.get::<Pagina<Nota>>(&ruta));
                let pedida = seleccion
                    .filter(|id| match &notas {
                        Some(Ok(p)) => !p.datos.iter().any(|n| n.id == *id),
                        Some(Err(_)) => false,
                        None => true,
                    })
                    .map(|id| (id, api.get::<Nota>(&format!("/notas/{id}"))));
                (
                    notas,
                    pedida,
                    explorando
                        .then(|| api.get::<Vec<NotaIndice>>(&ambito.filtrar("/notas/indice"))),
                    api.get::<Pagina<Tag>>(&ambito.ruta_tags()),
                    api.get::<Vec<Carpeta>>(&ambito.filtrar("/carpetas")),
                )
            })
            .await;
        this.update_in(cx, |this, window, cx| {
            if this.revision != revision || this.guardando {
                return;
            }
            // Editando no se tocan los selectores del formulario.
            if this.modo == ModoEditor::Lectura {
                if let Ok(tags) = tags {
                    this.tags = tags.datos;
                }
                if let Ok(carpetas) = carpetas {
                    this.carpetas = carpetas;
                    this.sincronizar_selectores_carpeta(window, cx);
                }
            }
            let abierta = this.seleccion.and_then(|id| this.buscar_nota(id)).cloned();
            if let Some(Ok(indice)) = indice {
                this.indice = indice;
            }
            if let Some(Ok(p)) = notas {
                this.total = p.total_elementos;
                this.notas = p.datos;
                ordenar_notas(&mut this.notas);
                let editando = matches!(this.modo, ModoEditor::Editar(_));
                let en_lista = this.notas.iter().any(|n| Some(n.id) == this.seleccion);
                match abierta {
                    // Lo que se edita, o ya no sale en la lista, se queda como estaba.
                    Some(nota) if editando || !en_lista => this.abierta = Some(nota),
                    Some(_) => this.abierta = None,
                    None if this.seleccion.is_none() && this.modo == ModoEditor::Lectura => {
                        this.elegir_siguiente()
                    }
                    None => {}
                }
            }
            if let Some((id, r)) = pedida {
                reemplazar_abierta(this, id, r, cx);
            }
            cx.notify();
        })
        .ok();
    })
    .detach();
}

/// Aplica la copia pedida aparte, salvo que entretanto se eligiera otra nota o se abriera el
/// editor. Si ya no existe, deja de verse.
fn reemplazar_abierta(
    vista: &mut NotasView,
    id: i64,
    respuesta: Result<Nota, ErrorApi>,
    cx: &mut Context<NotasView>,
) {
    if vista.seleccion != Some(id) || vista.modo != ModoEditor::Lectura {
        return;
    }
    match respuesta {
        // Ni una copia anterior a la que ya se ve (guardada entretanto, o la de sin conexión).
        Ok(nota)
            if Ambito::de(&nota) == Some(vista.ambito)
                && vista
                    .buscar_nota(id)
                    .is_none_or(|n| n.updated_at <= nota.updated_at) =>
        {
            vista.abriendo = None;
            vista.abierta = Some(nota);
        }
        Err(e) if e.estado == Some(404) => {
            vista.abriendo = None;
            vista.elegir_siguiente();
            vista.cargar_enlaces(cx);
        }
        _ => {}
    }
}
