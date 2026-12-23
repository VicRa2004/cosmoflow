//! Refresco silencioso de la lista (o cuadrícula) al cambiar las notas en el servidor. Como en
//! la web, el detalle abierto en el editor no se vuelve a pedir: evita el eco del autoguardado.

use gpui_kit::*;

use super::{ModoEditor, NotasView, ordenar_notas, ruta_listado};
use crate::eventos::{Recurso, al_cambiar};
use crate::modelos::{Carpeta, Nota, NotaIndice, Pagina, Tag};

pub(super) fn suscribir(window: &mut Window, cx: &mut Context<NotasView>) -> Subscription {
    Subscription::join(
        al_cambiar(Recurso::Notas, window, cx, refrescar),
        al_salir_del_editor(window, cx),
    )
}

/// Mientras se edita, el detalle conserva la versión de partida: al salir del editor se vuelve
/// a pedir, o «Cancelar» enseñaría una nota que ya cambió en el servidor.
fn al_salir_del_editor(window: &mut Window, cx: &mut Context<NotasView>) -> Subscription {
    let mut editada = None;
    cx.observe_in(&cx.entity(), window, move |vista, _, window, cx| {
        let ahora = match vista.modo {
            ModoEditor::Editar(id) => Some(id),
            _ => None,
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
    let revision = vista.revision;
    let explorando = vista.explorando();
    let ambito = vista.ambito;
    let ruta = ambito.filtrar(&ruta_listado(
        &vista.ultima_busqueda,
        vista.filtro_tag,
        vista.filtro_carpeta,
    ));
    let api = crate::api(cx);
    cx.spawn_in(window, async move |this, cx| {
        let (notas, indice, tags, carpetas) = cx
            .background_spawn(async move {
                (
                    (!explorando).then(|| api.get::<Pagina<Nota>>(&ruta)),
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
            cx.notify();
        })
        .ok();
    })
    .detach();
}
