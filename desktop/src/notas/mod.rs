//! Notas: lista ordenada con fijadas arriba o cuadrícula de carpetas (`explorador.rs`), filtros
//! por carpeta y tags, menú contextual y detalle/editor completo en Markdown, con wikilinks,
//! enlaces entrantes e historial de versiones. La misma vista sirve para las notas personales y
//! para las de un proyecto (`Ambito`).

mod carpetas;
mod datos;
mod explorador;
mod historial;
mod importar;
mod tiempo_real;
mod wikilinks;

use gpui_kit::assets::IconName;
use gpui_kit::component::*;
use gpui_kit::component::{
    ActiveTheme, IndexPath,
    alert::Alert,
    button::{Button, ButtonVariants as _},
    input::{Input, InputEvent, InputState, Textarea, TextareaState},
    menu::{ContextMenuExt as _, PopupMenuItem},
    notification::Notification,
    select::{Select, SelectEvent, SelectState},
    spinner::Spinner,
    tag::Tag as UiTag,
    text::TextView,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde_json::json;

use crate::adjuntos::{Adjuntos, Destino};
use crate::modelos::{Carpeta, Nota, NotaIndice, Pagina, Referencia, Tag};

pub use datos::Ambito;
use datos::{
    OpcionCarpeta, Permiso, Permisos, construir_cuerpo_actualizar, construir_cuerpo_crear,
    extracto_nota, formatear_fecha, hay_cambios, nota_coincide_filtros, opciones_carpeta,
    ordenar_notas, ruta_listado, validar_titulo,
};
use wikilinks::{convertir_wikilinks, titulo_de_wikilink};

actions!(cosmoflow, [EditarNota, GuardarNota, CancelarEdicion]);

const CONTEXTO: &str = "Notas";

pub fn registrar_atajos(cx: &mut App) {
    let m = if cx.platform_info().is_mac() {
        "cmd"
    } else {
        "ctrl"
    };
    let atajo = |tecla: &str| -> &'static str { format!("{m}-{tecla}").leak() };
    cx.bind_keys([
        KeyBinding::new(atajo("e"), EditarNota, Some(CONTEXTO)),
        KeyBinding::new(atajo("s"), GuardarNota, Some(CONTEXTO)),
        KeyBinding::new("escape", CancelarEdicion, Some(CONTEXTO)),
    ]);
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum ModoEditor {
    Lectura,
    Crear,
    Editar(i64),
}

/// Se pidió abrir una nota de un proyecto distinto al que muestra la vista.
pub struct NotaDeProyecto {
    pub id: i64,
    pub organizacion_id: i64,
    pub proyecto_id: i64,
}
impl EventEmitter<NotaDeProyecto> for NotasView {}

pub struct NotasView {
    ambito: Ambito,
    permisos: Permisos,
    busqueda: Entity<InputState>,
    ultima_busqueda: String,
    filtro_carpeta: Option<i64>,
    filtro_carpeta_select: Entity<SelectState<Vec<OpcionCarpeta>>>,
    filtro_tag: Option<i64>,
    tags: Vec<Tag>,
    carpetas: Vec<Carpeta>,
    notas: Vec<Nota>,
    total: i64,
    /// Cuadrícula de carpetas en vez de lista (preferencia local).
    vista_carpetas: bool,
    /// Todas las notas del ámbito, sin contenido, para la cuadrícula.
    indice: Vec<NotaIndice>,
    seleccion: Option<i64>,
    /// La seleccionada, pedida por id: puede no estar en `notas` (búsqueda global, wikilinks,
    /// cuadrícula). Si está, manda sobre la copia de `notas`.
    abierta: Option<Nota>,
    /// Nota cuya carga está en curso.
    abriendo: Option<i64>,
    /// Notas que enlazan a `enlaces_de` con `[[…]]`.
    enlaces: Vec<Referencia>,
    enlaces_de: Option<i64>,
    /// Archivos de la nota en lectura.
    adjuntos: Option<Entity<Adjuntos>>,
    cargando: bool,
    error: Option<SharedString>,
    /// Descarta respuestas de una carga anterior si llegó una nueva petición entretanto.
    revision: u64,
    modo: ModoEditor,
    editor_titulo: Entity<InputState>,
    editor_contenido: Entity<TextareaState>,
    editor_carpeta_select: Entity<SelectState<Vec<OpcionCarpeta>>>,
    editor_tags: Vec<i64>,
    guardando: bool,
    duplicando: bool,
    foco: FocusHandle,
    _suscripciones: Vec<Subscription>,
}

impl NotasView {
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self::con_ambito(Ambito::Personal, window, cx)
    }

    pub fn con_ambito(ambito: Ambito, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let busqueda = cx.new(|cx| InputState::new(window, cx).placeholder("Buscar notas…"));
        let filtro_carpeta_select = cx.new(|cx| {
            SelectState::new(
                opciones_carpeta(&[], "Todas las carpetas"),
                Some(IndexPath::default()),
                window,
                cx,
            )
        });
        let editor_titulo =
            cx.new(|cx| InputState::new(window, cx).placeholder("Título de la nota"));
        let editor_contenido = cx.new(|cx| {
            TextareaState::new(window, cx)
                .soft_wrap(true)
                .placeholder("Escribe tu nota en Markdown…")
        });
        let editor_carpeta_select = cx.new(|cx| {
            SelectState::new(
                opciones_carpeta(&[], "Sin carpeta"),
                Some(IndexPath::default()),
                window,
                cx,
            )
        });

        let sub_busqueda = cx.subscribe_in(&busqueda, window, |this, _, e, window, cx| {
            match e {
                InputEvent::PressEnter { .. } => {
                    this.cargar_interno(false, window, cx);
                }
                InputEvent::Change => {
                    // Al pulsar el botón de limpiar en el input, recarga automáticamente.
                    if this.busqueda.read(cx).value().trim().is_empty()
                        && !this.ultima_busqueda.is_empty()
                    {
                        this.cargar_interno(false, window, cx);
                    }
                }
                _ => {}
            }
        });
        let sub_carpeta = cx.subscribe_in(
            &filtro_carpeta_select,
            window,
            |this, _, e: &SelectEvent<Vec<OpcionCarpeta>>, window, cx| {
                let SelectEvent::Confirm(valor) = e;
                let nuevo = valor.flatten();
                if nuevo != this.filtro_carpeta {
                    this.filtro_carpeta = nuevo;
                    this.seleccion = None;
                    this.cargar_interno(false, window, cx);
                }
            },
        );

        let mut vista = Self {
            ambito,
            permisos: Permisos::default(),
            busqueda,
            ultima_busqueda: String::new(),
            filtro_carpeta: None,
            filtro_carpeta_select,
            filtro_tag: None,
            tags: vec![],
            carpetas: vec![],
            notas: vec![],
            total: 0,
            vista_carpetas: crate::preferencias::notas_en_carpetas(cx),
            indice: vec![],
            seleccion: None,
            abierta: None,
            abriendo: None,
            enlaces: vec![],
            enlaces_de: None,
            adjuntos: None,
            cargando: false,
            error: None,
            revision: 0,
            modo: ModoEditor::Lectura,
            editor_titulo,
            editor_contenido,
            editor_carpeta_select,
            editor_tags: vec![],
            guardando: false,
            duplicando: false,
            foco: cx.focus_handle(),
            _suscripciones: vec![sub_busqueda, sub_carpeta],
        };
        vista
            ._suscripciones
            .push(tiempo_real::suscribir(window, cx));
        vista.cargar(window, cx);
        vista
    }

    pub fn cargar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(adjuntos) = &self.adjuntos {
            adjuntos.update(cx, |v, cx| v.cargar(cx));
        }
        self.cargar_interno(true, window, cx);
    }

    fn cargar_interno(
        &mut self,
        cargar_catalogos: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.revision += 1;
        let revision = self.revision;
        self.cargando = true;
        self.error = None;
        cx.notify();

        let api = crate::api(cx);
        let busqueda = self.busqueda.read(cx).value().trim().to_string();
        self.ultima_busqueda = busqueda.clone();
        // La comparten la bóveda personal y las de proyecto.
        self.vista_carpetas = crate::preferencias::notas_en_carpetas(cx);
        let ambito = self.ambito;
        let ruta = ambito.filtrar(&ruta_listado(
            &busqueda,
            self.filtro_tag,
            self.filtro_carpeta,
        ));
        let explorando = self.explorando();

        cx.spawn_in(window, async move |this, cx| {
            let (r_notas, r_indice, r_tags, r_carpetas, r_permisos) = cx
                .background_spawn(async move {
                    let notas = (!explorando).then(|| api.get::<Pagina<Nota>>(&ruta));
                    let indice = explorando
                        .then(|| api.get::<Vec<NotaIndice>>(&ambito.filtrar("/notas/indice")));
                    let tags =
                        cargar_catalogos.then(|| api.get::<Pagina<Tag>>(&ambito.ruta_tags()));
                    let carpetas = cargar_catalogos
                        .then(|| api.get::<Vec<Carpeta>>(&ambito.filtrar("/carpetas")));
                    let permisos =
                        cargar_catalogos.then(|| api.get::<Vec<Permiso>>("/permisos/mios"));
                    (notas, indice, tags, carpetas, permisos)
                })
                .await;

            this.update_in(cx, |this, window, cx| {
                if this.revision != revision {
                    return;
                }
                this.cargando = false;

                match r_permisos {
                    Some(Ok(lista)) => this.permisos = Permisos::de_lista(lista),
                    Some(Err(e)) if matches!(e.estado, None | Some(404)) => {
                        this.permisos = Permisos::Todos;
                    }
                    _ => {}
                }
                if let Some(Ok(p_tags)) = r_tags {
                    this.tags = p_tags.datos;
                    if let Some(tag_activo) = this.filtro_tag
                        && !this.tags.iter().any(|t| t.id == tag_activo)
                    {
                        this.filtro_tag = None;
                    }
                }
                if let Some(Ok(carpetas)) = r_carpetas {
                    // Se empezó a editar (desde la búsqueda global) antes de conocer las carpetas:
                    // sin esto el selector se quedaría en «Sin carpeta».
                    let por_elegir = match this.modo {
                        ModoEditor::Editar(id) => this.carpeta_desconocida(id),
                        _ => None,
                    };
                    this.carpetas = carpetas;
                    this.sincronizar_selectores_carpeta(window, cx);
                    if por_elegir.is_some() {
                        this.editor_carpeta_select
                            .update(cx, |s, cx| s.set_selected_value(&por_elegir, window, cx));
                    }
                }

                let seleccion_anterior = this.seleccion;
                match (r_notas, r_indice) {
                    (Some(Ok(p)), _) => {
                        this.total = p.total_elementos;
                        this.notas = p.datos;
                        ordenar_notas(&mut this.notas);
                        this.conciliar_seleccion(window, cx);
                    }
                    (_, Some(Ok(indice))) => {
                        this.indice = indice;
                        this.conciliar_seleccion(window, cx);
                    }
                    (Some(Err(e)), _) | (_, Some(Err(e))) => {
                        this.error = Some(if e.estado.is_none() && ambito != Ambito::Personal {
                            "Las notas compartidas necesitan conexión.".into()
                        } else {
                            e.mensaje.into()
                        });
                    }
                    (None, None) => {}
                }
                if matches!(this.modo, ModoEditor::Editar(id) if Some(id) != this.seleccion)
                    && this.seleccion != seleccion_anterior
                {
                    this.modo = ModoEditor::Lectura;
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Se ve la cuadrícula: buscar o filtrar por tag vuelve a la lista de resultados.
    fn explorando(&self) -> bool {
        self.vista_carpetas && self.ultima_busqueda.is_empty() && self.filtro_tag.is_none()
    }

    fn buscar_nota(&self, id: i64) -> Option<&Nota> {
        self.abierta.iter().chain(&self.notas).find(|n| n.id == id)
    }

    /// Carpeta de la nota cuando aún no está entre las cargadas.
    fn carpeta_desconocida(&self, id: i64) -> Option<i64> {
        let carpeta_id = self.buscar_nota(id)?.carpeta_id?;
        (!self.carpetas.iter().any(|c| c.id == carpeta_id)).then_some(carpeta_id)
    }

    /// Tras recargar: conserva la nota abierta (y la refresca si no vino en la lista) o elige
    /// la primera.
    fn conciliar_seleccion(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let explorando = self.explorando();
        match self.seleccion {
            Some(id) if self.abriendo == Some(id) => {}
            Some(id) if !explorando && self.notas.iter().any(|n| n.id == id) => {
                self.abierta = None;
            }
            Some(id) if explorando || self.abierta.as_ref().is_some_and(|n| n.id == id) => {
                self.traer_nota(id, window, cx);
            }
            _ => self.elegir_siguiente(),
        }
        self.cargar_enlaces(cx);
    }

    /// La primera de la lista; en la cuadrícula no se abre ninguna sola.
    fn elegir_siguiente(&mut self) {
        self.abierta = None;
        self.seleccion = if self.explorando() {
            None
        } else {
            self.notas.first().map(|n| n.id)
        };
    }

    /// Hay una edición abierta con algo sin guardar.
    fn edicion_con_cambios(&self, cx: &App) -> bool {
        let nota = match self.modo {
            ModoEditor::Lectura => return false,
            ModoEditor::Crear => None,
            ModoEditor::Editar(id) => match self.buscar_nota(id) {
                // Sin la original no se puede comparar: se protege lo escrito.
                None => return true,
                nota => nota,
            },
        };
        let carpeta_id = nota
            .and_then(|n| self.carpeta_desconocida(n.id))
            .or_else(|| {
                let select = self.editor_carpeta_select.read(cx);
                select.selected_value().copied().flatten()
            });
        hay_cambios(
            &self.editor_titulo.read(cx).value(),
            &self.editor_contenido.read(cx).value(),
            carpeta_id,
            &self.editor_tags,
            nota,
        )
    }

    /// Abre una nota que puede no estar en la lista (búsqueda global, enlaces, cuadrícula).
    /// Con cambios sin guardar no navega: avisa.
    pub fn abrir_por_id(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        if self.guardando {
            return;
        }
        if self.edicion_con_cambios(cx) {
            window.push_notification(
                Notification::warning(
                    "Tienes cambios sin guardar. Guarda o cancela la edición para abrir otra nota.",
                ),
                cx,
            );
            return;
        }
        if self.abierta.as_ref().is_some_and(|n| n.id != id) {
            self.abierta = None;
        }
        self.seleccion = Some(id);
        self.modo = ModoEditor::Lectura;
        self.traer_nota(id, window, cx);
        self.cargar_enlaces(cx);
        self.foco.focus(window, cx);
        cx.notify();
    }

    fn traer_nota(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        self.abriendo = Some(id);
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.get::<Nota>(&format!("/notas/{id}")) })
                .await;
            this.update_in(cx, |this, window, cx| {
                // Se abrió otra, o ya llegó una versión más nueva al guardar.
                if this.abriendo != Some(id) {
                    return;
                }
                this.abriendo = None;
                if this.seleccion != Some(id) {
                    return;
                }
                match r {
                    // La de un proyecto se ve en su organización, con sus carpetas y tags.
                    Ok(nota) if Ambito::de(&nota) != Some(this.ambito) => {
                        if let (Some(organizacion_id), Some(proyecto_id)) =
                            (nota.organizacion_id, nota.proyecto_id)
                        {
                            cx.emit(NotaDeProyecto {
                                id,
                                organizacion_id,
                                proyecto_id,
                            });
                        }
                        this.elegir_siguiente();
                        this.cargar_enlaces(cx);
                    }
                    Ok(nota) => this.abierta = Some(nota),
                    // Sin red pero con una copia a la vista: se sigue viendo.
                    Err(e) if e.estado.is_none() && this.buscar_nota(id).is_some() => {}
                    Err(e) => {
                        if this.modo != ModoEditor::Editar(id) {
                            this.elegir_siguiente();
                            this.cargar_enlaces(cx);
                        }
                        // Un id local deja de existir al sincronizarse: no es un fallo.
                        if id > 0 {
                            window.push_notification(Notification::error(e.mensaje), cx);
                        }
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Notas que enlazan a la abierta. Es un dato secundario: si falla, no se muestra.
    fn cargar_enlaces(&mut self, cx: &mut Context<Self>) {
        if self.enlaces_de != self.seleccion {
            self.enlaces.clear();
            self.enlaces_de = self.seleccion;
        }
        let Some(id) = self.seleccion.filter(|id| *id > 0) else {
            return;
        };
        let api = crate::api(cx);
        cx.spawn(async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    api.get::<Vec<Referencia>>(&format!("/notas/{id}/enlaces-entrantes"))
                })
                .await;
            this.update(cx, |this, cx| {
                if let Ok(enlaces) = r
                    && this.enlaces_de == Some(id)
                {
                    this.enlaces = enlaces;
                    cx.notify();
                }
            })
            .ok();
        })
        .detach();
    }

    /// Refleja una nota cambiada (editada, fijada, movida o restaurada) en todas sus copias.
    fn aplicar_nota(&mut self, nota: Nota, cx: &mut Context<Self>) {
        if let Some(local) = self.indice.iter_mut().find(|n| n.id == nota.id) {
            *local = NotaIndice::from(&nota);
        }
        if let Some(i) = self.notas.iter().position(|n| n.id == nota.id) {
            if nota_coincide_filtros(&nota, self.filtro_tag, self.filtro_carpeta) {
                self.notas[i] = nota.clone();
                ordenar_notas(&mut self.notas);
            } else {
                self.notas.remove(i);
                self.total = (self.total - 1).max(0);
            }
        }
        if self.abriendo == Some(nota.id) {
            self.abriendo = None;
        }
        if self.seleccion == Some(nota.id) {
            self.abierta = Some(nota);
            // Dependen del título, que pudo cambiar.
            self.cargar_enlaces(cx);
        }
        cx.notify();
    }

    /// Añade una nota recién creada y la abre, aunque no cumpla los filtros; si entretanto se
    /// empezó a editar otra, solo la añade.
    fn incorporar_creada(&mut self, nota: Nota, window: &mut Window, cx: &mut Context<Self>) {
        self.anadir(&nota);
        if self.modo == ModoEditor::Lectura && Ambito::de(&nota) == Some(self.ambito) {
            self.mostrar_nota(nota, window, cx);
        }
        cx.notify();
    }

    /// Suma una nota nueva a la lista y la cuadrícula, si es del ámbito.
    fn anadir(&mut self, nota: &Nota) {
        if Ambito::de(nota) != Some(self.ambito) {
            return;
        }
        self.indice.push(NotaIndice::from(nota));
        if !self.explorando() && nota_coincide_filtros(nota, self.filtro_tag, self.filtro_carpeta) {
            self.notas.push(nota.clone());
            ordenar_notas(&mut self.notas);
            self.total += 1;
        }
    }

    fn mostrar_nota(&mut self, nota: Nota, window: &mut Window, cx: &mut Context<Self>) {
        self.seleccion = Some(nota.id);
        self.abriendo = None;
        self.abierta = Some(nota);
        self.cargar_enlaces(cx);
        self.foco.focus(window, cx);
        cx.notify();
    }

    /// Destino de un `[[wikilink]]`: la nota con ese título en el mismo ámbito (personales o
    /// del proyecto) o, si no existe, ofrece crearla.
    fn abrir_wikilink(
        &mut self,
        titulo: String,
        proyecto_id: Option<i64>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let mut ruta = format!("/notas?limite=1&titulo={}", crate::api::codificar(&titulo));
        if let Some(id) = proyecto_id {
            ruta.push_str(&format!("&proyectoId={id}"));
        }
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.get::<Pagina<Nota>>(&ruta) })
                .await;
            this.update_in(cx, |this, window, cx| match r {
                // Se empezó a editar mientras llegaba: abrirla perdería lo escrito.
                Ok(_) if this.modo != ModoEditor::Lectura => {}
                Ok(p) => match p.datos.into_iter().next() {
                    Some(nota) => this.mostrar_nota(nota, window, cx),
                    None if this.permisos.puede("crear") => {
                        this.ofrecer_crear(titulo, proyecto_id, window, cx)
                    }
                    None => window.push_notification(
                        Notification::warning(format!("No hay ninguna nota «{titulo}».")),
                        cx,
                    ),
                },
                Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
            })
            .ok();
        })
        .detach();
    }

    fn ofrecer_crear(
        &mut self,
        titulo: String,
        proyecto_id: Option<i64>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let vista = cx.entity().downgrade();
        window.open_alert_dialog(cx, move |dialog, _, _| {
            let vista = vista.clone();
            let nueva = titulo.clone();
            dialog
                .title(format!("No hay ninguna nota «{titulo}»"))
                .child(if proyecto_id.is_some() {
                    "Se buscó en las notas de este proyecto."
                } else {
                    "Se buscó en tus notas personales."
                })
                .button_props(
                    gpui_kit::component::dialog::DialogButtonProps::default()
                        .ok_text("Crear nota")
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    vista
                        .update(cx, |v, cx| {
                            v.crear_enlazada(nueva.clone(), proyecto_id, window, cx)
                        })
                        .ok();
                    true
                })
        });
    }

    fn crear_enlazada(
        &mut self,
        titulo: String,
        proyecto_id: Option<i64>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let mut cuerpo = json!({ "titulo": titulo });
        if let Some(id) = proyecto_id {
            cuerpo["proyectoId"] = json!(id);
        }
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.post::<Nota>("/notas", cuerpo) })
                .await;
            this.update_in(cx, |this, window, cx| match r {
                Ok(nota) => this.incorporar_creada(nota, window, cx),
                Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
            })
            .ok();
        })
        .detach();
    }

    fn sincronizar_selectores_carpeta(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(id) = self.filtro_carpeta
            && !self.carpetas.iter().any(|c| c.id == id)
        {
            self.filtro_carpeta = None;
        }
        let filtro_ops = opciones_carpeta(&self.carpetas, "Todas las carpetas");
        let valor_filtro = self.filtro_carpeta;
        self.filtro_carpeta_select.update(cx, |select, cx| {
            select.set_items(filtro_ops, window, cx);
            select.set_selected_value(&valor_filtro, window, cx);
        });

        let editor_actual = self
            .editor_carpeta_select
            .read(cx)
            .selected_value()
            .copied()
            .flatten()
            .filter(|id| self.carpetas.iter().any(|c| c.id == *id));
        let editor_ops = opciones_carpeta(&self.carpetas, "Sin carpeta");
        self.editor_carpeta_select.update(cx, |select, cx| {
            select.set_items(editor_ops, window, cx);
            select.set_selected_value(&editor_actual, window, cx);
        });
    }

    fn filtrar_por_tag(
        &mut self,
        tag_id: Option<i64>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let nuevo = if self.filtro_tag == tag_id {
            None
        } else {
            tag_id
        };
        if nuevo == self.filtro_tag {
            return;
        }
        self.filtro_tag = nuevo;
        self.seleccion = None;
        self.cargar_interno(false, window, cx);
    }

    /// Abre el formulario completo en el panel derecho para crear una nota nueva.
    pub fn abrir_nueva(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.guardando || self.permisos.niega("crear") {
            return;
        }
        self.editor_titulo
            .update(cx, |e, cx| e.set_value(String::new(), window, cx));
        self.editor_contenido
            .update(cx, |e, cx| e.set_value(String::new(), window, cx));
        self.editor_tags.clear();
        let carpeta_inicial = self.filtro_carpeta;
        let ops = opciones_carpeta(&self.carpetas, "Sin carpeta");
        self.editor_carpeta_select.update(cx, |select, cx| {
            select.set_items(ops, window, cx);
            select.set_selected_value(&carpeta_inicial, window, cx);
        });
        self.modo = ModoEditor::Crear;
        self.editor_titulo
            .read(cx)
            .focus_handle(cx)
            .focus(window, cx);
        cx.notify();
    }

    fn seleccionar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        if self.guardando {
            return;
        }
        if self.seleccion != Some(id) || self.modo != ModoEditor::Lectura {
            self.seleccion = Some(id);
            self.modo = ModoEditor::Lectura;
            // La copia de la lista es la buena al elegir desde ella.
            self.abierta = None;
            self.abriendo = None;
            self.cargar_enlaces(cx);
        }
        self.foco.focus(window, cx);
        cx.notify();
    }

    fn iniciar_edicion(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(id) = self.seleccion {
            self.iniciar_edicion_nota(id, window, cx);
        }
    }

    fn iniciar_edicion_nota(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        if self.guardando
            || self.modo == ModoEditor::Editar(id)
            || self.permisos.niega("actualizar")
        {
            return;
        }
        let Some(nota) = self.buscar_nota(id).cloned() else {
            return;
        };
        if self.seleccion != Some(id) {
            self.seleccion = Some(id);
            self.abierta = None;
            self.cargar_enlaces(cx);
        }
        self.editor_titulo
            .update(cx, |e, cx| e.set_value(nota.titulo, window, cx));
        self.editor_contenido
            .update(cx, |e, cx| e.set_value(nota.contenido, window, cx));
        self.editor_tags = nota.tag_ids;
        let ops = opciones_carpeta(&self.carpetas, "Sin carpeta");
        let carpeta_id = nota.carpeta_id;
        self.editor_carpeta_select.update(cx, |select, cx| {
            select.set_items(ops, window, cx);
            select.set_selected_value(&carpeta_id, window, cx);
        });
        self.modo = ModoEditor::Editar(id);
        self.editor_contenido
            .read(cx)
            .focus_handle(cx)
            .focus(window, cx);
        cx.notify();
    }

    fn cancelar_edicion(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.modo == ModoEditor::Lectura || self.guardando {
            return;
        }
        self.modo = ModoEditor::Lectura;
        self.foco.focus(window, cx);
        cx.notify();
    }

    fn alternar_tag_editor(&mut self, tag_id: i64, cx: &mut Context<Self>) {
        if self.guardando {
            return;
        }
        if let Some(pos) = self.editor_tags.iter().position(|id| *id == tag_id) {
            self.editor_tags.remove(pos);
        } else {
            self.editor_tags.push(tag_id);
        }
        cx.notify();
    }

    fn guardar_edicion(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.modo == ModoEditor::Lectura || self.guardando {
            return;
        }
        let titulo = match validar_titulo(&self.editor_titulo.read(cx).value()) {
            Ok(t) => t,
            Err(msg) => {
                window.push_notification(Notification::error(msg), cx);
                return;
            }
        };
        let contenido = self.editor_contenido.read(cx).value().to_string();
        let carpeta_id = self
            .editor_carpeta_select
            .read(cx)
            .selected_value()
            .copied()
            .flatten();
        let tag_ids = self.editor_tags.clone();
        let modo = self.modo;

        self.guardando = true;
        cx.notify();

        let api = crate::api(cx);
        match modo {
            ModoEditor::Crear => {
                let mut cuerpo = construir_cuerpo_crear(&titulo, &contenido, carpeta_id, &tag_ids);
                if let Some(id) = self.ambito.proyecto_id() {
                    cuerpo["proyectoId"] = json!(id);
                }
                cx.spawn_in(window, async move |this, cx| {
                    let r = cx
                        .background_spawn(async move { api.post::<Nota>("/notas", cuerpo) })
                        .await;
                    this.update_in(cx, |this, window, cx| {
                        this.guardando = false;
                        match r {
                            Ok(creada) => {
                                this.modo = ModoEditor::Lectura;
                                this.incorporar_creada(creada, window, cx);
                            }
                            Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                        }
                        cx.notify();
                    })
                    .ok();
                })
                .detach();
            }
            ModoEditor::Editar(id) => {
                let actual = self.buscar_nota(id);
                let color_actual = actual.and_then(|n| n.color.clone());
                // La que el selector aún no puede mostrar no cambia.
                let carpeta_id = self.carpeta_desconocida(id).or(carpeta_id);
                let cuerpo = construir_cuerpo_actualizar(
                    &titulo,
                    &contenido,
                    color_actual.as_deref(),
                    carpeta_id,
                    &tag_ids,
                );
                cx.spawn_in(window, async move |this, cx| {
                    let r = cx
                        .background_spawn(async move {
                            api.put::<Nota>(&format!("/notas/{id}"), cuerpo)
                        })
                        .await;
                    this.update_in(cx, |this, window, cx| {
                        this.guardando = false;
                        match r {
                            Ok(actualizada) => {
                                this.modo = ModoEditor::Lectura;
                                this.aplicar_nota(actualizada, cx);
                                this.foco.focus(window, cx);
                            }
                            Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                        }
                        cx.notify();
                    })
                    .ok();
                })
                .detach();
            }
            ModoEditor::Lectura => {}
        }
    }

    fn alternar_fijada(
        &mut self,
        id: i64,
        fijar: bool,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        let cuerpo = json!({ "isFijada": fijar });
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.put::<Nota>(&format!("/notas/{id}"), cuerpo) })
                .await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(actualizada) => this.aplicar_nota(actualizada, cx),
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Clona la nota en su carpeta y ámbito; con `abrir`, muestra la copia (como el botón de la
    /// cabecera en la web; desde el menú contextual solo se añade a la lista).
    fn duplicar(&mut self, id: i64, abrir: bool, window: &mut Window, cx: &mut Context<Self>) {
        if self.duplicando {
            return;
        }
        self.duplicando = true;
        cx.notify();
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    // La copia sale de lo que hay en el servidor: antes va lo hecho sin red.
                    if api.pendientes() > 0 {
                        api.sincronizar()?;
                    }
                    api.post::<Nota>(&format!("/notas/{id}/duplicar"), json!({}))
                })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.duplicando = false;
                match r {
                    Ok(copia) => {
                        // Si entretanto se cambió de nota, no se salta a la copia.
                        let abrir = abrir && this.seleccion == Some(id);
                        this.anadir(&copia);
                        if abrir && this.modo == ModoEditor::Lectura {
                            this.mostrar_nota(copia, window, cx);
                        }
                        window.push_notification(Notification::success("Nota duplicada."), cx);
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn confirmar_eliminar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let titulo = self
            .buscar_nota(id)
            .map(|n| n.titulo.clone())
            .or_else(|| {
                let nota = self.indice.iter().find(|n| n.id == id)?;
                Some(nota.titulo.clone())
            })
            .unwrap_or_default();
        let mensaje = if titulo.is_empty() {
            "Irá a la papelera; podrás restaurarla durante 30 días.".to_string()
        } else {
            format!("«{titulo}» irá a la papelera; podrás restaurarla durante 30 días.")
        };
        let vista = cx.entity().downgrade();
        window.open_alert_dialog(cx, move |dialog, _, _| {
            let vista = vista.clone();
            dialog
                .title("¿Eliminar la nota?")
                .child(mensaje.clone())
                .button_props(
                    gpui_kit::component::dialog::DialogButtonProps::default()
                        .ok_text("Eliminar")
                        .ok_variant(gpui_kit::component::button::ButtonVariant::Danger)
                        .show_cancel(true)
                        .cancel_text("Cancelar"),
                )
                .on_ok(move |_, window, cx| {
                    vista.update(cx, |v, cx| v.eliminar(id, window, cx)).ok();
                    true
                })
        });
    }

    fn eliminar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.delete(&format!("/notas/{id}")) })
                .await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(()) => {
                        this.indice.retain(|n| n.id != id);
                        if let Some(i) = this.notas.iter().position(|n| n.id == id) {
                            this.notas.remove(i);
                            this.total = (this.total - 1).max(0);
                        }
                        if this.seleccion == Some(id) {
                            this.modo = ModoEditor::Lectura;
                            this.elegir_siguiente();
                            this.cargar_enlaces(cx);
                        }
                        window.push_notification(
                            Notification::success("Nota enviada a la papelera."),
                            cx,
                        );
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn nombre_carpeta(&self, carpeta_id: Option<i64>) -> Option<&str> {
        let id = carpeta_id?;
        self.carpetas
            .iter()
            .find(|c| c.id == id)
            .map(|c| c.nombre.as_str())
    }

    fn fila(&self, n: &Nota, cx: &mut Context<Self>) -> impl IntoElement {
        let id = n.id;
        let is_fijada = n.is_fijada;
        let seleccionada = self.seleccion == Some(id);
        let carpeta = if self.filtro_carpeta.is_none() {
            self.nombre_carpeta(n.carpeta_id)
        } else {
            None
        };
        let extracto = extracto_nota(&n.contenido, carpeta);
        let arrastrado = explorador::Arrastrado::nota(n.id, n.carpeta_id, &n.titulo);
        let vista = cx.entity().downgrade();
        let permisos = self.permisos.clone();

        v_flex()
            .id(("nota", id as u64))
            .gap_1()
            .px_3()
            .py_2()
            .rounded(cx.theme().radius)
            .when(seleccionada, |d| d.bg(cx.theme().accent))
            .hover(|d| d.bg(cx.theme().accent.opacity(0.6)))
            .on_click(cx.listener(move |this, _, window, cx| {
                this.seleccionar(id, window, cx);
            }))
            .child(
                h_flex()
                    .gap_2()
                    .when(is_fijada, |d| {
                        d.child(
                            Icon::new(IconName::Pin)
                                .small()
                                .text_color(cx.theme().muted_foreground),
                        )
                    })
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .truncate()
                            .text_sm()
                            .font_medium()
                            .child(n.titulo.clone()),
                    )
                    .child(
                        div()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .child(formatear_fecha(&n.updated_at).to_string()),
                    ),
            )
            .when_some(extracto, |d, texto| {
                d.child(
                    div()
                        .w_full()
                        .min_w_0()
                        .truncate()
                        .text_xs()
                        .text_color(cx.theme().muted_foreground)
                        .child(texto),
                )
            })
            .context_menu(move |menu, _, _| {
                let vista_editar = vista.clone();
                let menu = if permisos.puede("actualizar") {
                    menu.item(
                        PopupMenuItem::new("Editar")
                            .icon(IconName::Pencil)
                            .on_click(move |_, window, cx| {
                                vista_editar
                                    .update(cx, |v, cx| v.iniciar_edicion_nota(id, window, cx))
                                    .ok();
                            }),
                    )
                } else {
                    menu
                };
                explorador::acciones_nota(menu, &arrastrado, is_fijada, &vista, &permisos)
            })
    }

    fn detalle_lectura(
        &self,
        n: &Nota,
        adjuntos: Entity<Adjuntos>,
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        let id = n.id;
        let is_fijada = n.is_fijada;
        let fecha = formatear_fecha(&n.updated_at).to_string();
        let carpeta = self.nombre_carpeta(n.carpeta_id).map(str::to_string);
        let tags_nota: Vec<String> = self
            .tags
            .iter()
            .filter(|t| n.tag_ids.contains(&t.id))
            .map(|t| t.nombre.clone())
            .collect();
        let tiene_metadatos = carpeta.is_some() || !tags_nota.is_empty();
        let puede_editar = self.permisos.puede("actualizar");

        v_flex()
            .id("detalle-nota")
            .size_full()
            .overflow_y_scroll()
            .p_6()
            .gap_4()
            .child(
                h_flex()
                    .flex_wrap()
                    .gap_2()
                    .items_start()
                    .child(
                        v_flex()
                            .flex_1()
                            // Con poco ancho, las acciones bajan a otra línea.
                            .min_w(rems(14.))
                            .gap_1()
                            .child(
                                h_flex()
                                    .gap_2()
                                    .when(is_fijada, |d| {
                                        d.child(
                                            Icon::new(IconName::Pin)
                                                .small()
                                                .text_color(cx.theme().muted_foreground),
                                        )
                                    })
                                    .child(
                                        div()
                                            .flex_1()
                                            .min_w_0()
                                            .text_xl()
                                            .font_semibold()
                                            .child(n.titulo.clone()),
                                    ),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(cx.theme().muted_foreground)
                                    .child(format!("Actualizada: {fecha}")),
                            ),
                    )
                    // En un solo bloque: si no caben junto al título, bajan juntas.
                    .child(
                        h_flex()
                            .gap_2()
                            .when(puede_editar, |fila| {
                                fila.child(
                                    Button::new("fijar-nota")
                                        .icon(if is_fijada {
                                            IconName::PinOff
                                        } else {
                                            IconName::Pin
                                        })
                                        .label(if is_fijada { "Desfijar" } else { "Fijar" })
                                        .outline()
                                        .small()
                                        .on_click(cx.listener(move |this, _, window, cx| {
                                            this.alternar_fijada(id, !is_fijada, window, cx);
                                        })),
                                )
                                .child(
                                    Button::new("editar-nota")
                                        .icon(IconName::Pencil)
                                        .label("Editar")
                                        .outline()
                                        .small()
                                        .on_click(cx.listener(|this, _, window, cx| {
                                            this.iniciar_edicion(window, cx);
                                        })),
                                )
                            })
                            .when(self.permisos.puede("crear"), |fila| {
                                fila.child(
                                    Button::new("duplicar-nota")
                                        .icon(IconName::Copy)
                                        .ghost()
                                        .small()
                                        .tooltip("Duplicar")
                                        .loading(self.duplicando)
                                        .disabled(self.duplicando || id < 0)
                                        .on_click(cx.listener(move |this, _, window, cx| {
                                            this.duplicar(id, true, window, cx);
                                        })),
                                )
                            })
                            .child(
                                Button::new("historial-nota")
                                    .icon(IconName::Clock)
                                    .ghost()
                                    .small()
                                    .tooltip("Historial de versiones")
                                    // Creada sin conexión: aún no tiene versiones en el servidor.
                                    .disabled(id < 0)
                                    .on_click(cx.listener(move |this, _, window, cx| {
                                        let restaurable = this.permisos.puede("actualizar");
                                        historial::abrir(
                                            id,
                                            restaurable,
                                            cx.entity().downgrade(),
                                            window,
                                            cx,
                                        );
                                    })),
                            )
                            .when(self.permisos.puede("eliminar"), |fila| {
                                fila.child(
                                    Button::new("eliminar-nota")
                                        .icon(IconName::Delete)
                                        .ghost()
                                        .small()
                                        .tooltip("Eliminar")
                                        .on_click(cx.listener(move |this, _, window, cx| {
                                            this.confirmar_eliminar(id, window, cx);
                                        })),
                                )
                            }),
                    ),
            )
            .when(tiene_metadatos, |d| {
                d.child(
                    h_flex()
                        .flex_wrap()
                        .gap_2()
                        .when_some(carpeta, |row, nombre| {
                            row.child(
                                UiTag::secondary().small().child(
                                    h_flex()
                                        .gap_1()
                                        .child(Icon::new(IconName::Folder).xsmall())
                                        .child(nombre),
                                ),
                            )
                        })
                        .children(
                            tags_nota
                                .into_iter()
                                .map(|nombre| UiTag::secondary().outline().small().child(nombre)),
                        ),
                )
            })
            .child(div().h_px().w_full().bg(cx.theme().border))
            .child(if n.contenido.trim().is_empty() {
                div()
                    .text_sm()
                    .text_color(cx.theme().muted_foreground)
                    .child(if puede_editar {
                        "Sin contenido. Pulsa Editar para escribir."
                    } else {
                        "Sin contenido."
                    })
                    .into_any_element()
            } else {
                let vista = cx.entity().downgrade();
                let proyecto_id = n.proyecto_id;
                TextView::markdown(
                    ("contenido-nota", id as u64),
                    convertir_wikilinks(&n.contenido),
                )
                .selectable(true)
                .on_link_click(move |url, evento, window, cx| {
                    if !evento.standard_click() && !evento.is_middle_click() {
                        return;
                    }
                    match titulo_de_wikilink(url) {
                        Some(titulo) => {
                            vista
                                .update(cx, |v, cx| {
                                    v.abrir_wikilink(titulo, proyecto_id, window, cx)
                                })
                                .ok();
                        }
                        None => cx.open_url(url),
                    }
                })
                .into_any_element()
            })
            // Sin esto el contenedor con scroll encoge la sección en notas largas.
            .child(div().flex_shrink_0().child(adjuntos))
            .when(!self.enlaces.is_empty(), |d| {
                d.child(self.enlaces_entrantes(cx))
            })
    }

    /// «Enlazada desde»: las notas que enlazan a esta con `[[…]]`.
    fn enlaces_entrantes(&self, cx: &mut Context<Self>) -> impl IntoElement {
        v_flex()
            .gap_1()
            .pt_4()
            .border_t_1()
            .border_color(cx.theme().border)
            .child(
                div()
                    .text_xs()
                    .font_medium()
                    .text_color(cx.theme().muted_foreground)
                    .child(format!("Enlazada desde ({})", self.enlaces.len())),
            )
            .children(self.enlaces.iter().map(|enlace| {
                let id = enlace.id;
                h_flex().child(
                    Button::new(("enlace-entrante", id as u64))
                        .ghost()
                        .small()
                        .icon(IconName::FileText)
                        .label(enlace.titulo.clone())
                        .on_click(cx.listener(move |this, _, window, cx| {
                            this.abrir_por_id(id, window, cx);
                        })),
                )
            }))
    }

    fn detalle_edicion(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let es_creacion = self.modo == ModoEditor::Crear;
        let etiqueta_guardar = match (self.guardando, es_creacion) {
            (true, _) => "Guardando…",
            (false, true) => "Crear",
            (false, false) => "Guardar",
        };
        let tiene_metadatos = !self.carpetas.is_empty() || !self.tags.is_empty();

        v_flex()
            .id("editor-nota")
            .size_full()
            .p_6()
            .gap_4()
            .child(
                h_flex()
                    .gap_2()
                    .child(
                        Input::new(&self.editor_titulo)
                            .flex_1()
                            .disabled(self.guardando),
                    )
                    .child(
                        Button::new("cancelar-nota")
                            .label("Cancelar")
                            .outline()
                            .small()
                            .disabled(self.guardando)
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.cancelar_edicion(window, cx);
                            })),
                    )
                    .child(
                        Button::new("guardar-nota")
                            .primary()
                            .small()
                            .icon(IconName::Save)
                            .label(etiqueta_guardar)
                            .loading(self.guardando)
                            .disabled(self.guardando)
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.guardar_edicion(window, cx);
                            })),
                    ),
            )
            .when(tiene_metadatos, |d| {
                d.child(
                    v_flex()
                        .gap_3()
                        .when(!self.carpetas.is_empty(), |col| {
                            col.child(
                                h_flex()
                                    .gap_3()
                                    .child(
                                        div()
                                            .text_xs()
                                            .font_medium()
                                            .text_color(cx.theme().muted_foreground)
                                            .child("Carpeta"),
                                    )
                                    .child(
                                        div().w_64().child(
                                            Select::new(&self.editor_carpeta_select)
                                                .small()
                                                .icon(IconName::Folder)
                                                .placeholder("Sin carpeta")
                                                .disabled(self.guardando),
                                        ),
                                    ),
                            )
                        })
                        .when(!self.tags.is_empty(), |col| {
                            col.child(
                                v_flex()
                                    .gap_1p5()
                                    .child(
                                        div()
                                            .text_xs()
                                            .font_medium()
                                            .text_color(cx.theme().muted_foreground)
                                            .child("Tags"),
                                    )
                                    .child(h_flex().flex_wrap().gap_1p5().children(
                                        self.tags.iter().map(|tag| {
                                            let tag_id = tag.id;
                                            let activo = self.editor_tags.contains(&tag_id);
                                            Button::new(("editor-tag", tag_id as u64))
                                                .xsmall()
                                                .label(tag.nombre.clone())
                                                .disabled(self.guardando)
                                                .when(activo, |b| b.primary().icon(IconName::Check))
                                                .when(!activo, |b| b.outline())
                                                .on_click(cx.listener(move |this, _, _, cx| {
                                                    this.alternar_tag_editor(tag_id, cx);
                                                }))
                                        }),
                                    )),
                            )
                        }),
                )
            })
            .child(
                Textarea::new(&self.editor_contenido)
                    .flex_1()
                    .min_h_0()
                    .disabled(self.guardando),
            )
    }
}

impl Render for NotasView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let seleccionada = self.seleccion.and_then(|id| self.buscar_nota(id)).cloned();
        let explorando = self.explorando();
        let adjuntos = seleccionada
            .as_ref()
            .filter(|_| self.modo == ModoEditor::Lectura)
            .map(|n| {
                let editable = self.permisos.puede("actualizar");
                Adjuntos::para(
                    &mut self.adjuntos,
                    Destino::Nota(n.id),
                    editable,
                    window,
                    cx,
                )
            });
        let filas: Vec<_> = self
            .notas
            .iter()
            .map(|n| self.fila(n, cx).into_any_element())
            .collect();

        let conteo = if explorando {
            self.resumen_carpeta()
        } else if self.total == 1 {
            "1 nota".to_string()
        } else {
            format!("{} notas", self.total)
        };

        let cabecera = v_flex()
            .p_3()
            .gap_2p5()
            .child(
                h_flex()
                    .gap_2()
                    .child(Input::new(&self.busqueda).small().cleanable(true).flex_1())
                    .child(
                        Button::new("vista-notas")
                            .icon(if self.vista_carpetas {
                                IconName::List
                            } else {
                                IconName::LayoutGrid
                            })
                            .small()
                            .outline()
                            .tooltip(if self.vista_carpetas {
                                "Ver como lista"
                            } else {
                                "Ver como carpetas"
                            })
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.alternar_vista(window, cx);
                            })),
                    )
                    .when(self.permisos.puede("crear"), |fila| {
                        fila.child(
                            Button::new("importar-obsidian")
                                .icon(IconName::Upload)
                                .small()
                                .outline()
                                .tooltip("Importar de Obsidian")
                                .on_click(cx.listener(|this, _, window, cx| {
                                    this.abrir_importar(window, cx);
                                })),
                        )
                        .child(
                            Button::new("nueva-nota")
                                .icon(IconName::Plus)
                                .small()
                                .tooltip("Nueva nota")
                                .on_click(cx.listener(|this, _, window, cx| {
                                    this.abrir_nueva(window, cx);
                                })),
                        )
                    }),
            )
            .child(
                h_flex()
                    .gap_2()
                    .when(explorando, |fila| fila.child(self.migas(cx)))
                    .when(!explorando && !self.carpetas.is_empty(), |fila| {
                        fila.child(
                            Select::new(&self.filtro_carpeta_select)
                                .small()
                                .icon(IconName::Folder)
                                .placeholder("Todas las carpetas")
                                .flex_1(),
                        )
                    })
                    .when(!explorando && self.carpetas.is_empty(), |fila| {
                        fila.child(
                            div()
                                .flex_1()
                                .text_xs()
                                .text_color(cx.theme().muted_foreground)
                                .child("Sin carpetas"),
                        )
                    })
                    .child(self.menu_carpetas(cx)),
            )
            .when(!self.tags.is_empty(), |col| {
                col.child(
                    h_flex()
                        .flex_wrap()
                        .gap_1p5()
                        .child(
                            Button::new("filtro-tag-todos")
                                .xsmall()
                                .label("Todos")
                                .when(self.filtro_tag.is_none(), |b| b.primary())
                                .when(self.filtro_tag.is_some(), |b| b.outline())
                                .on_click(cx.listener(|this, _, window, cx| {
                                    this.filtrar_por_tag(None, window, cx);
                                })),
                        )
                        .children(self.tags.iter().map(|tag| {
                            let tag_id = tag.id;
                            let activo = self.filtro_tag == Some(tag_id);
                            Button::new(("filtro-tag", tag_id as u64))
                                .xsmall()
                                .label(tag.nombre.clone())
                                .when(activo, |b| b.primary())
                                .when(!activo, |b| b.outline())
                                .on_click(cx.listener(move |this, _, window, cx| {
                                    this.filtrar_por_tag(Some(tag_id), window, cx);
                                }))
                        })),
                )
            });

        let lista = v_flex()
            .size_full()
            .child(cabecera)
            .child(
                v_flex()
                    .id("lista-notas")
                    .flex_1()
                    .min_h_0()
                    .overflow_y_scroll()
                    .px_2()
                    .pb_2()
                    .gap_px()
                    .map(|d| match (&self.error, self.cargando, filas.is_empty()) {
                        (Some(e), _, _) => {
                            d.child(div().p_2().child(Alert::error("error-notas", e.clone())))
                        }
                        (None, cargando, _) if explorando => d.child(self.cuadricula(cargando, cx)),
                        (None, true, true) => {
                            d.child(div().p_4().flex().justify_center().child(Spinner::new()))
                        }
                        (None, false, true) => d.child(
                            div()
                                .p_4()
                                .text_sm()
                                .text_color(cx.theme().muted_foreground)
                                .child("No hay notas aquí."),
                        ),
                        _ => d.children(filas),
                    }),
            )
            .child(
                div()
                    .px_3()
                    .py_1p5()
                    .border_t_1()
                    .border_color(cx.theme().border)
                    .text_xs()
                    .text_color(cx.theme().muted_foreground)
                    .child(conteo),
            );

        h_flex()
            .id("notas")
            .size_full()
            .track_focus(&self.foco)
            .key_context(CONTEXTO)
            .on_action(cx.listener(|this, _: &EditarNota, window, cx| {
                this.iniciar_edicion(window, cx);
            }))
            .on_action(cx.listener(|this, _: &GuardarNota, window, cx| {
                this.guardar_edicion(window, cx);
            }))
            .on_action(cx.listener(|this, _: &CancelarEdicion, window, cx| {
                this.cancelar_edicion(window, cx);
            }))
            .child(
                h_resizable("notas-paneles")
                    .on_resize(crate::preferencias::guardar_ancho_panel("notas-paneles", 0))
                    .child(
                        resizable_panel()
                            .size(crate::preferencias::ancho_panel("notas-paneles", 380., cx))
                            .size_range(px(260.)..px(720.))
                            .child(lista),
                    )
                    .child(resizable_panel().child(div().size_full().map(|d| {
                        if self.modo != ModoEditor::Lectura {
                            d.child(self.detalle_edicion(cx))
                        } else if let Some((n, adjuntos)) = seleccionada.zip(adjuntos) {
                            d.child(self.detalle_lectura(&n, adjuntos, cx))
                        } else if self.abriendo.is_some() {
                            d.flex()
                                .items_center()
                                .justify_center()
                                .child(Spinner::new())
                        } else {
                            d.flex()
                                .items_center()
                                .justify_center()
                                .text_color(cx.theme().muted_foreground)
                                .child(
                                    v_flex()
                                        .items_center()
                                        .gap_2()
                                        .child("Selecciona una nota")
                                        .when(self.permisos.puede("crear"), |col| {
                                            col.child(
                                                Button::new("vacio-nueva-nota")
                                                    .label("Nueva nota")
                                                    .on_click(cx.listener(
                                                        |this, _, window, cx| {
                                                            this.abrir_nueva(window, cx);
                                                        },
                                                    )),
                                            )
                                        }),
                                )
                        }
                    }))),
            )
    }
}
