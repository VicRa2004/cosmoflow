//! Paleta (Ctrl/Cmd+K): comandos y, desde 2 caracteres, búsqueda global (`GET /api/busqueda`)
//! en tareas, notas, recordatorios, proyectos y equipos, como `PaletaComandos` de la web.

use std::time::Duration;

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme,
    command::{Command, CommandGroup, CommandItem, CommandState},
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;

use crate::espacio::{Comando, Espacio};
use crate::modelos::ResultadosBusqueda;
use crate::organizaciones::DetalleOrg;

/// Límites de `q` en el backend.
const MIN_CONSULTA: usize = 2;
const MAX_CONSULTA: usize = 100;
/// Pausa al escribir antes de consultar al servidor.
const ESPERA: Duration = Duration::from_millis(250);

/// Adónde lleva una fila de la paleta.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Destino {
    /// Posición en la lista de comandos.
    Comando(usize),
    Tarea(i64),
    Nota(i64),
    Recordatorio(i64),
    Organizacion(i64, DetalleOrg),
}

type Fila = (SharedString, IconName, Destino);

pub struct Paleta {
    estado: Entity<CommandState>,
    espacio: WeakEntity<Espacio>,
    comandos: Vec<(&'static str, IconName, Comando)>,
    consulta: String,
    resultados: ResultadosBusqueda,
    error: Option<SharedString>,
    /// Al sustituirla se cancela la búsqueda anterior.
    _busqueda: Task<()>,
}

impl Paleta {
    /// Abre la paleta en un diálogo con el cursor en el buscador.
    pub fn abrir(
        espacio: WeakEntity<Espacio>,
        comandos: Vec<(&'static str, IconName, Comando)>,
        window: &mut Window,
        cx: &mut App,
    ) {
        let estado = cx.new(|cx| CommandState::new(window, cx));
        let paleta = cx.new(|_| Self {
            estado: estado.clone(),
            espacio,
            comandos,
            consulta: String::new(),
            resultados: ResultadosBusqueda::default(),
            error: None,
            _busqueda: Task::ready(()),
        });
        window.open_dialog(cx, move |dialog, _, _| {
            dialog
                .w(px(520.))
                .p_0()
                .close_button(false)
                .child(paleta.clone())
        });
        // `open_dialog` enfoca el propio diálogo; sin esto las flechas no llegan a la paleta.
        estado.update(cx, |s, cx| s.focus(window, cx));
    }

    fn cargando(&self, valor: bool, window: &mut Window, cx: &mut Context<Self>) {
        self.estado
            .update(cx, |s, cx| s.set_loading(valor, window, cx));
    }

    fn consultar(&mut self, texto: &str, window: &mut Window, cx: &mut Context<Self>) {
        self.consulta = texto.trim().chars().take(MAX_CONSULTA).collect();
        self.error = None;
        if self.consulta.chars().count() < MIN_CONSULTA {
            self._busqueda = Task::ready(());
            self.resultados = ResultadosBusqueda::default();
            self.cargando(false, window, cx);
            cx.notify();
            return;
        }
        // Los resultados anteriores se quedan hasta que lleguen los nuevos.
        self.cargando(true, window, cx);
        let api = crate::api(cx);
        let ruta = format!("/busqueda?q={}", crate::api::codificar(&self.consulta));
        self._busqueda = cx.spawn_in(window, async move |this, cx| {
            cx.background_executor().timer(ESPERA).await;
            let r = cx
                .background_spawn(async move { api.get::<ResultadosBusqueda>(&ruta) })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.cargando(false, window, cx);
                match r {
                    Ok(resultados) => this.resultados = resultados,
                    Err(e) => {
                        this.resultados = ResultadosBusqueda::default();
                        this.error = Some(
                            if e.estado.is_none() {
                                "Sin conexión: solo se muestran los comandos.".to_string()
                            } else {
                                format!("No se pudo buscar: {}", e.mensaje)
                            }
                            .into(),
                        );
                    }
                }
                cx.notify();
            })
            .ok();
        });
        cx.notify();
    }

    fn elegir(&mut self, destino: Destino, window: &mut Window, cx: &mut Context<Self>) {
        window.close_dialog(cx);
        // Los comandos se ejecutan aquí: el diálogo no está dentro del árbol del espacio, así
        // que una Action despachada desde la paleta no le llegaría.
        let comando = match destino {
            Destino::Comando(i) => self.comandos.get(i).map(|(_, _, c)| c.clone()),
            _ => None,
        };
        self.espacio
            .update(cx, |e, cx| match destino {
                Destino::Comando(_) => {
                    if let Some(comando) = comando {
                        comando(e, window, cx);
                    }
                }
                Destino::Tarea(id) => e.abrir_tarea(id, window, cx),
                Destino::Nota(id) => e.abrir_nota(id, window, cx),
                Destino::Recordatorio(id) => e.abrir_recordatorio(id, window, cx),
                Destino::Organizacion(org, detalle) => {
                    e.abrir_en_organizacion(org, detalle, window, cx)
                }
            })
            .ok();
    }
}

impl Render for Paleta {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let grupos = grupos(
            &self.consulta,
            self.comandos.iter().map(|(t, i, _)| (*t, *i)),
            &self.resultados,
        );
        let error = self.error.clone();
        let paleta = cx.entity().downgrade();
        let paleta_consulta = paleta.clone();
        let mut command = Command::new(&self.estado)
            // Filtra `grupos`: el servidor también busca en el contenido, que aquí no se ve.
            .filterable(false)
            .bordered(false)
            .placeholder("Buscar tareas, notas, recordatorios, proyectos, equipos o comandos…")
            .max_h(px(400.))
            .empty(|_, _, cx| {
                div()
                    .py_6()
                    .text_center()
                    .text_sm()
                    .text_color(cx.theme().muted_foreground)
                    .child("Sin resultados")
            });
        for (titulo, filas) in &grupos {
            command = command.group(
                CommandGroup::new().label(*titulo).items(
                    filas
                        .iter()
                        .map(|(t, i, _)| CommandItem::new().label(t.clone()).icon(*i)),
                ),
            );
        }
        command
            .when_some(error, |c, e| {
                c.footer(move |_, _, cx| {
                    div()
                        .px_3()
                        .py_2()
                        .text_xs()
                        .text_color(cx.theme().muted_foreground)
                        .child(e.clone())
                })
            })
            .on_query(move |texto, window, cx| {
                paleta_consulta
                    .update(cx, |p, cx| p.consultar(texto, window, cx))
                    .ok();
            })
            .on_cancel(|window, cx| window.close_dialog(cx))
            .on_confirm(move |indice, window, cx| {
                let destino = grupos
                    .get(indice.section)
                    .and_then(|(_, filas)| filas.get(indice.row))
                    .map(|(_, _, d)| *d);
                if let Some(destino) = destino {
                    paleta
                        .update(cx, |p, cx| p.elegir(destino, window, cx))
                        .ok();
                }
            })
    }
}

/// Minúsculas y sin tildes: «telefono» encuentra «Teléfono».
fn normalizar(texto: &str) -> String {
    texto
        .to_lowercase()
        .chars()
        .map(|c| match c {
            'á' => 'a',
            'é' => 'e',
            'í' => 'i',
            'ó' => 'o',
            'ú' | 'ü' => 'u',
            'ñ' => 'n',
            _ => c,
        })
        .collect()
}

/// Grupos con filas, en orden: los comandos que coinciden y lo encontrado por tipo.
fn grupos(
    consulta: &str,
    comandos: impl Iterator<Item = (&'static str, IconName)>,
    r: &ResultadosBusqueda,
) -> Vec<(&'static str, Vec<Fila>)> {
    let consulta = normalizar(consulta);
    let comandos: Vec<Fila> = comandos
        .enumerate()
        .filter(|(_, (t, _))| normalizar(t).contains(&consulta))
        .map(|(i, (t, icono))| (t.into(), icono, Destino::Comando(i)))
        .collect();
    let tareas = r.tareas.iter().map(|t| {
        let titulo = t.titulo.clone().into();
        (titulo, IconName::ListTodo, Destino::Tarea(t.id))
    });
    let notas = r.notas.iter().map(|n| {
        let titulo = n.titulo.clone().into();
        (titulo, IconName::StickyNote, Destino::Nota(n.id))
    });
    let recordatorios = r.recordatorios.iter().map(|r| {
        let titulo = r.titulo.clone().into();
        (titulo, IconName::AlarmClock, Destino::Recordatorio(r.id))
    });
    let proyectos = r.proyectos.iter().map(|p| {
        let destino = Destino::Organizacion(p.organizacion_id, DetalleOrg::Proyecto(p.id));
        (p.nombre.clone().into(), IconName::Folder, destino)
    });
    let equipos = r.equipos.iter().map(|e| {
        let destino = Destino::Organizacion(e.organizacion_id, DetalleOrg::Equipo(e.id));
        (e.nombre.clone().into(), IconName::Users, destino)
    });
    let mut grupos = vec![
        ("Comandos", comandos),
        ("Tareas", tareas.collect()),
        ("Notas", notas.collect()),
        ("Recordatorios", recordatorios.collect()),
        ("Proyectos", proyectos.collect()),
        ("Equipos", equipos.collect()),
    ];
    grupos.retain(|(_, filas)| !filas.is_empty());
    grupos
}

#[cfg(test)]
mod tests {
    use super::{Destino, DetalleOrg, IconName, ResultadosBusqueda, grupos};

    const COMANDOS: [(&str, IconName); 2] = [
        ("Ir a configuración", IconName::Settings),
        ("Nueva nota", IconName::FilePlus),
    ];

    #[test]
    fn filtra_comandos_sin_tildes_y_conserva_su_posicion() {
        let vacio = ResultadosBusqueda::default();
        let g = grupos("", COMANDOS.into_iter(), &vacio);
        assert_eq!((g.len(), g[0].1.len()), (1, 2));
        let g = grupos("NOTA", COMANDOS.into_iter(), &vacio);
        assert_eq!(g[0].1[0].2, Destino::Comando(1));
        let g = grupos("configuracion", COMANDOS.into_iter(), &vacio);
        assert_eq!(g[0].1[0].2, Destino::Comando(0));
        assert!(grupos("zzz", COMANDOS.into_iter(), &vacio).is_empty());
    }

    #[test]
    fn muestra_lo_encontrado_aunque_el_titulo_no_coincida_y_omite_grupos_vacios() {
        let r: ResultadosBusqueda = serde_json::from_value(serde_json::json!({
            "tareas": [{ "id": 4, "titulo": "Compra" }],
            "notas": [],
            "recordatorios": [{ "id": 7, "titulo": "Pagar dominio" }],
            "proyectos": [{ "id": 2, "nombre": "Web", "organizacionId": 9 }],
            "equipos": [{ "id": 3, "nombre": "Diseño", "organizacionId": 9 }],
        }))
        .unwrap();
        let g = grupos("zzz", COMANDOS.into_iter(), &r);
        let destinos: Vec<_> = g.iter().map(|(t, f)| (*t, f[0].2)).collect();
        assert_eq!(
            destinos,
            [
                ("Tareas", Destino::Tarea(4)),
                ("Recordatorios", Destino::Recordatorio(7)),
                (
                    "Proyectos",
                    Destino::Organizacion(9, DetalleOrg::Proyecto(2))
                ),
                ("Equipos", Destino::Organizacion(9, DetalleOrg::Equipo(3))),
            ]
        );
    }
}
