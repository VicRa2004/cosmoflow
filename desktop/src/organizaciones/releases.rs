//! «Builds y releases» de un proyecto, como `ReleasesProyectoPage` de la web: versiones con sus
//! artefactos. Todo va directo al servidor (sin copia sin conexión) y lo puede hacer cualquiera
//! con acceso al proyecto, igual que allí.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use gpui_kit::assets::IconName;
use gpui_kit::component::ActiveTheme;
use gpui_kit::component::alert::Alert;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::dialog::DialogFooter;
use gpui_kit::component::input::{Input, InputState, Textarea, TextareaState};
use gpui_kit::component::menu::{DropdownMenu as _, PopupMenuItem};
use gpui_kit::component::notification::Notification;
use gpui_kit::component::progress::Progress;
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::text::TextView;
use gpui_kit::component::*;
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde::Deserialize;
use serde_json::{Value, json};

use super::confirmar_peligro;
use crate::conversacion_tarea::fecha_local;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Estado {
    #[default]
    Borrador,
    Publicado,
    Archivado,
}

impl Estado {
    const TODOS: [Self; 3] = [Self::Borrador, Self::Publicado, Self::Archivado];

    fn valor(self) -> &'static str {
        match self {
            Self::Borrador => "borrador",
            Self::Publicado => "publicado",
            Self::Archivado => "archivado",
        }
    }

    fn etiqueta(self) -> &'static str {
        match self {
            Self::Borrador => "Borrador",
            Self::Publicado => "Publicado",
            Self::Archivado => "Archivado",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Plataforma {
    Android,
    Ios,
    Windows,
    Linux,
    Macos,
    Web,
    Recursos,
    #[serde(other)]
    Otro,
}

impl Plataforma {
    const TODAS: [Self; 8] = [
        Self::Android,
        Self::Ios,
        Self::Windows,
        Self::Linux,
        Self::Macos,
        Self::Web,
        Self::Recursos,
        Self::Otro,
    ];

    fn valor(self) -> &'static str {
        match self {
            Self::Android => "android",
            Self::Ios => "ios",
            Self::Windows => "windows",
            Self::Linux => "linux",
            Self::Macos => "macos",
            Self::Web => "web",
            Self::Recursos => "recursos",
            Self::Otro => "otro",
        }
    }

    fn etiqueta(self) -> &'static str {
        match self {
            Self::Android => "Android",
            Self::Ios => "iOS",
            Self::Windows => "Windows",
            Self::Linux => "Linux",
            Self::Macos => "macOS",
            Self::Web => "Web",
            Self::Recursos => "Recursos",
            Self::Otro => "Otro",
        }
    }

    fn icono(self) -> IconName {
        match self {
            Self::Android | Self::Ios => IconName::Smartphone,
            Self::Recursos => IconName::FileImage,
            Self::Web => IconName::FileCode,
            Self::Otro => IconName::FileArchive,
            _ => IconName::Package,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
struct Autor {
    nombre: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Artefacto {
    id: i64,
    nombre: String,
    plataforma: Plataforma,
    bytes: u64,
    sha256: String,
    url: String,
    subido_por: Option<Autor>,
    created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Release {
    id: i64,
    version: String,
    titulo: String,
    notas: String,
    estado: Estado,
    publicado_en: Option<String>,
    created_at: String,
    creado_por: Option<Autor>,
    artefactos: Vec<Artefacto>,
}

struct Subida {
    nombre: String,
    total: u64,
    enviados: Arc<AtomicU64>,
}

fn ruta_releases(organizacion_id: i64, proyecto_id: i64) -> String {
    format!("/organizaciones/{organizacion_id}/proyectos/{proyecto_id}/releases")
}

fn ruta_listado(base: &str, filtro: Option<Estado>) -> String {
    match filtro {
        Some(estado) => format!("{base}?estado={}", estado.valor()),
        None => base.to_string(),
    }
}

/// El nombre que propone el servidor nunca trae rutas: no puede salirse del directorio elegido.
fn nombre_seguro(nombre: &str) -> String {
    let limpio: String = nombre
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default()
        .chars()
        .filter(|c| !c.is_control())
        .collect();
    match limpio.trim() {
        "" | "." | ".." => "artefacto".into(),
        n => n.into(),
    }
}

/// Como `formatearTamanoBytes` de la web.
fn tamano(bytes: u64) -> String {
    if bytes < 1024 {
        format!("{bytes} B")
    } else if bytes < 1024 * 1024 {
        format!("{:.1} KB", bytes as f64 / 1024.0)
    } else {
        format!("{:.2} MB", bytes as f64 / 1024.0 / 1024.0)
    }
}

/// Las reglas de `releaseFormSchema`.
fn validar(version: &str, titulo: &str, notas: &str) -> Result<(), &'static str> {
    let version = version.trim();
    if version.is_empty() {
        return Err("La versión es obligatoria.");
    }
    if version.chars().count() > 64 {
        return Err("La versión admite máximo 64 caracteres.");
    }
    if !version
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "._+-".contains(c))
    {
        return Err("Solo letras, números, puntos, guiones y + (ej. 0.19.0)");
    }
    if titulo.trim().chars().count() > 150 {
        return Err("El título admite máximo 150 caracteres.");
    }
    if notas.chars().count() > 20_000 {
        return Err("Las notas admiten máximo 20 000 caracteres.");
    }
    Ok(())
}

fn solo_fecha(iso: &str) -> String {
    fecha_local(iso).chars().take(10).collect()
}

pub struct ReleasesView {
    base: String,
    releases: Vec<Release>,
    filtro: Option<Estado>,
    cargando: bool,
    error: Option<SharedString>,
    revision: u64,
    /// Plataforma elegida para subir en cada release; sin entrada, la infiere el servidor.
    plataformas: HashMap<i64, Plataforma>,
    subidas: HashMap<i64, Subida>,
    descargando: HashSet<i64>,
}

impl ReleasesView {
    pub fn new(
        organizacion_id: i64,
        proyecto_id: i64,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let mut vista = Self {
            base: ruta_releases(organizacion_id, proyecto_id),
            releases: vec![],
            filtro: None,
            cargando: false,
            error: None,
            revision: 0,
            plataformas: HashMap::new(),
            subidas: HashMap::new(),
            descargando: HashSet::new(),
        };
        vista.cargar(window, cx);
        vista
    }

    pub fn cargar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.revision += 1;
        let revision = self.revision;
        self.cargando = true;
        self.error = None;
        cx.notify();
        let api = crate::api(cx);
        let ruta = ruta_listado(&self.base, self.filtro);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move { api.get_sin_cache::<Vec<Release>>(&ruta) })
                .await;
            this.update(cx, |this, cx| {
                if this.revision != revision {
                    return;
                }
                this.cargando = false;
                match r {
                    Ok(releases) => this.releases = releases,
                    Err(e) => this.error = Some(e.mensaje.into()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn filtrar(&mut self, filtro: Option<Estado>, window: &mut Window, cx: &mut Context<Self>) {
        if self.filtro != filtro {
            self.filtro = filtro;
            self.releases.clear();
            self.cargar(window, cx);
        }
    }

    /// Cambio sin formulario (publicar, eliminar): avisa del resultado y recarga.
    fn ejecutar(
        &mut self,
        accion: impl FnOnce(&crate::api::Api) -> crate::api::Resultado<()> + Send + 'static,
        exito: &'static str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let r = cx.background_spawn(async move { accion(&api) }).await;
            this.update_in(cx, |this, window, cx| {
                match r {
                    Ok(()) => window.push_notification(Notification::success(exito), cx),
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                this.cargar(window, cx);
            })
            .ok();
        })
        .detach();
    }

    fn publicar(&mut self, id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let ruta = format!("{}/{id}", self.base);
        self.ejecutar(
            move |api| {
                api.put::<Value>(&ruta, json!({ "estado": "publicado" }))
                    .map(|_| ())
            },
            "Release actualizado",
            window,
            cx,
        );
    }

    fn confirmar_eliminar(&self, release: &Release, window: &mut Window, cx: &mut Context<Self>) {
        let ruta = format!("{}/{}", self.base, release.id);
        let vista = cx.entity().downgrade();
        confirmar_peligro(
            format!("¿Eliminar release v{}?", release.version),
            "Se borrará este release junto con todos sus artefactos subidos.",
            "Eliminar release",
            move |window, cx| {
                let ruta = ruta.clone();
                vista
                    .update(cx, |v, cx| {
                        v.ejecutar(
                            move |api| api.delete(&ruta),
                            "Release eliminado",
                            window,
                            cx,
                        )
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    fn confirmar_eliminar_artefacto(
        &self,
        release_id: i64,
        artefacto: &Artefacto,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let ruta = format!("{}/{release_id}/artefactos/{}", self.base, artefacto.id);
        let vista = cx.entity().downgrade();
        confirmar_peligro(
            "¿Eliminar artefacto?",
            format!("Se borrará «{}» de forma permanente.", artefacto.nombre),
            "Eliminar",
            move |window, cx| {
                let ruta = ruta.clone();
                vista
                    .update(cx, |v, cx| {
                        v.ejecutar(
                            move |api| api.delete(&ruta),
                            "Artefacto eliminado",
                            window,
                            cx,
                        )
                    })
                    .ok();
            },
            window,
            cx,
        );
    }

    fn elegir_archivos(&mut self, release_id: i64, window: &mut Window, cx: &mut Context<Self>) {
        let seleccion = cx.prompt_for_paths(PathPromptOptions {
            files: true,
            directories: false,
            multiple: true,
            prompt: Some("Selecciona los artefactos".into()),
        });
        cx.spawn_in(window, async move |this, cx| {
            let error = match seleccion.await {
                Ok(Ok(Some(rutas))) => {
                    this.update_in(cx, |this, window, cx| {
                        this.subir(release_id, rutas, window, cx)
                    })
                    .ok();
                    return;
                }
                Ok(Ok(None)) => return,
                Ok(Err(e)) => e.to_string(),
                Err(e) => e.to_string(),
            };
            this.update_in(cx, |_, window, cx| {
                window.push_notification(Notification::error(error), cx)
            })
            .ok();
        })
        .detach();
    }

    /// Uno a uno; al primer fallo no sigue, como la web.
    fn subir(
        &mut self,
        release_id: i64,
        archivos: Vec<PathBuf>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if archivos.is_empty() || self.subidas.contains_key(&release_id) {
            return;
        }
        let mut ruta = format!("{}/{release_id}/artefactos", self.base);
        if let Some(plataforma) = self.plataformas.get(&release_id) {
            ruta.push_str(&format!("?plataforma={}", plataforma.valor()));
        }
        let listado = self.base.clone();
        let api = crate::api(cx);
        let enviados = Arc::new(AtomicU64::new(0));
        self.subidas.insert(
            release_id,
            Subida {
                nombre: String::new(),
                total: 0,
                enviados: enviados.clone(),
            },
        );
        cx.notify();

        // Repinta el porcentaje mientras dure la subida.
        cx.spawn(async move |this, cx| {
            loop {
                cx.background_executor()
                    .timer(Duration::from_millis(250))
                    .await;
                let sigue = this.update(cx, |this, cx| {
                    cx.notify();
                    this.subidas.contains_key(&release_id)
                });
                if !matches!(sigue, Ok(true)) {
                    break;
                }
            }
        })
        .detach();

        cx.spawn_in(window, async move |this, cx| {
            let total = archivos.len();
            let mut subidos = 0;
            let mut error = None;
            for archivo in archivos {
                let nombre = archivo
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();
                this.update(cx, |this, _| {
                    if let Some(s) = this.subidas.get_mut(&release_id) {
                        s.nombre = nombre.clone();
                        s.total = std::fs::metadata(&archivo).map_or(0, |m| m.len());
                        s.enviados.store(0, Ordering::Relaxed);
                    }
                })
                .ok();
                let (api, ruta, listado, enviados) =
                    (api.clone(), ruta.clone(), listado.clone(), enviados.clone());
                let r = cx
                    .background_spawn(async move {
                        // Una petición corta antes renueva el token: con él caducado, el
                        // servidor cortaría la subida a medias.
                        api.get_sin_cache::<Value>(&listado)?;
                        api.subir_grande::<Value>(&ruta, &archivo, &enviados)
                    })
                    .await;
                match r {
                    Ok(_) => subidos += 1,
                    Err(e) => {
                        error = Some(format!("{nombre}: {}", e.mensaje));
                        break;
                    }
                }
            }
            this.update_in(cx, |this, window, cx| {
                this.subidas.remove(&release_id);
                if let Some(error) = error {
                    window.push_notification(Notification::error(error), cx);
                } else if subidos == total {
                    let aviso = if total == 1 {
                        "Artefacto subido".to_string()
                    } else {
                        format!("{total} artefactos subidos")
                    };
                    window.push_notification(Notification::success(aviso), cx);
                }
                this.cargar(window, cx);
            })
            .ok();
        })
        .detach();
    }

    fn descargar(&mut self, artefacto: &Artefacto, window: &mut Window, cx: &mut Context<Self>) {
        let id = artefacto.id;
        if self.descargando.contains(&id) {
            return;
        }
        let ruta = artefacto
            .url
            .strip_prefix("/api")
            .unwrap_or(&artefacto.url)
            .to_string();
        let nombre = nombre_seguro(&artefacto.nombre);
        let destino = cx.prompt_for_new_path(Path::new("."), Some(&nombre));
        let api = crate::api(cx);
        cx.spawn_in(window, async move |this, cx| {
            let destino = match destino.await {
                Ok(Ok(Some(destino))) => destino,
                Ok(Ok(None)) => return,
                _ => {
                    this.update_in(cx, |_, window, cx| {
                        window.push_notification(
                            Notification::error("No se pudo abrir el selector de destino."),
                            cx,
                        )
                    })
                    .ok();
                    return;
                }
            };
            this.update(cx, |this, cx| {
                this.descargando.insert(id);
                cx.notify();
            })
            .ok();
            let r = cx
                .background_spawn(async move { api.descargar_a_disco(&ruta, &destino) })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.descargando.remove(&id);
                match r {
                    Ok(()) => window.push_notification(
                        Notification::success(format!("{nombre} guardado.")),
                        cx,
                    ),
                    Err(e) => window.push_notification(
                        Notification::error(format!("{nombre}: {}", e.mensaje)),
                        cx,
                    ),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn abrir_formulario(
        &self,
        existente: Option<&Release>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let edicion = existente.is_some();
        let titulo = match existente {
            Some(r) => format!("Editar release {}", r.version),
            None => "Nuevo release".to_string(),
        };
        let vista = cx.entity().downgrade();
        let base = self.base.clone();
        let form = cx.new(|cx| FormRelease::new(base, existente, vista, window, cx));
        form.read(cx)
            .version
            .read(cx)
            .focus_handle(cx)
            .focus(window, cx);
        window.open_dialog(cx, move |dialog, _, cx| {
            let guardando = form.read(cx).guardando;
            let ok = form.clone();
            dialog
                .title(titulo.clone())
                .w(px(540.))
                .child(form.clone())
                .footer(
                    DialogFooter::new()
                        .child(
                            Button::new("cancelar-release")
                                .outline()
                                .label("Cancelar")
                                .disabled(guardando)
                                .on_click(|_, w, cx| w.close_dialog(cx)),
                        )
                        .child(
                            Button::new("guardar-release")
                                .primary()
                                .label(if edicion {
                                    "Guardar cambios"
                                } else {
                                    "Crear release"
                                })
                                .loading(guardando)
                                .disabled(guardando)
                                .on_click(move |_, w, cx| ok.update(cx, |f, cx| f.enviar(w, cx))),
                        ),
                )
        });
    }

    /// Comandos para publicar desde CI o la terminal (`GuiaCiCdDialog`).
    fn abrir_guia(&self, window: &mut Window, cx: &mut Context<Self>) {
        let api = crate::api(cx);
        let endpoint = format!("{}/api{}", api.url_web(), self.base);
        let crear = comando_crear(&endpoint);
        let subir = comando_subir(&endpoint);
        let tokens = format!("{}/perfil/conexiones", api.url_web());
        window.open_dialog(cx, move |dialog, _, cx| {
            let paso = |id: &'static str, titulo: &'static str, comando: &str, cx: &App| {
                v_flex()
                    .gap_1p5()
                    .child(
                        h_flex()
                            .justify_between()
                            .gap_2()
                            .child(div().text_sm().font_medium().child(titulo))
                            .child(boton_copiar(id, comando.to_string()).label("Copiar")),
                    )
                    .child(
                        v_flex()
                            .p_3()
                            .rounded(cx.theme().radius)
                            .border_1()
                            .border_color(cx.theme().border)
                            .bg(cx.theme().muted)
                            .font_family(cx.theme().mono_font_family.clone())
                            .text_xs()
                            .children(comando.lines().map(|l| div().child(l.to_string()))),
                    )
            };
            let tokens = tokens.clone();
            dialog
                .title("Subir builds desde CI/CD o terminal")
                .w(px(720.))
                .child(
                    v_flex()
                        .gap_4()
                        .child(div().text_sm().text_color(cx.theme().muted_foreground).child(
                            "Genera un token personal en tu perfil y úsalo en GitHub Actions o \
                             scripts locales para publicar aquí sin pasar por Drive.",
                        ))
                        .child(paso(
                            "copiar-crear",
                            "1. Crear el release y obtener su ID",
                            &crear,
                            cx,
                        ))
                        .child(paso(
                            "copiar-subir",
                            "2. Subir artefactos (.aab, .apk, .exe, .AppImage, etc.)",
                            &subir,
                            cx,
                        ))
                        .child(div().text_xs().text_color(cx.theme().muted_foreground).child(
                            "Puedes crear tu token en Perfil → Conexiones y tokens (en la web). \
                             Si limitas sus alcances, dale al menos organizaciones:escribir.",
                        ))
                        .child(
                            h_flex().child(
                                Button::new("abrir-tokens")
                                    .outline()
                                    .small()
                                    .icon(IconName::ExternalLink)
                                    .label("Abrir Conexiones y tokens")
                                    .on_click(move |_, _, _| {
                                        let _ = open::that(&tokens);
                                    }),
                            ),
                        ),
                )
        });
    }

    fn render_release(&self, release: &Release, cx: &mut Context<Self>) -> AnyElement {
        let id = release.id;
        let borrador = release.estado == Estado::Borrador;
        let color = match release.estado {
            Estado::Borrador => cx.theme().warning,
            Estado::Publicado => cx.theme().success,
            Estado::Archivado => cx.theme().muted_foreground,
        };
        let mut info = format!("Creado el {}", solo_fecha(&release.created_at));
        if let Some(autor) = &release.creado_por {
            info.push_str(&format!(" por {}", autor.nombre));
        }
        if let Some(fecha) = &release.publicado_en {
            info.push_str(&format!(" · Publicado el {}", solo_fecha(fecha)));
        }
        let n = release.artefactos.len();
        info.push_str(&format!(
            " · {n} {}",
            if n == 1 { "artefacto" } else { "artefactos" }
        ));
        let para_editar = release.clone();
        let para_eliminar = release.clone();

        v_flex()
            .flex_none()
            .p_4()
            .gap_3()
            .rounded(cx.theme().radius)
            .border_1()
            .border_color(cx.theme().border)
            .child(
                h_flex()
                    .gap_2()
                    .items_start()
                    .child(
                        v_flex()
                            .flex_1()
                            .min_w_0()
                            .gap_1()
                            .child(
                                h_flex()
                                    .gap_2()
                                    .flex_wrap()
                                    .child(Icon::new(IconName::Tag).small())
                                    .child(
                                        div()
                                            .font_semibold()
                                            .child(format!("v{}", release.version)),
                                    )
                                    .child(
                                        div()
                                            .px_2()
                                            .rounded_full()
                                            .border_1()
                                            .border_color(color)
                                            .text_xs()
                                            .text_color(color)
                                            .child(release.estado.etiqueta()),
                                    )
                                    .when(!release.titulo.is_empty(), |f| {
                                        f.child(
                                            div().text_sm().child(format!("· {}", release.titulo)),
                                        )
                                    }),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(cx.theme().muted_foreground)
                                    .child(info),
                            ),
                    )
                    .when(borrador, |f| {
                        f.child(
                            Button::new(("publicar-release", id as u64))
                                .outline()
                                .small()
                                .icon(IconName::CircleCheck)
                                .label("Publicar")
                                .on_click(
                                    cx.listener(move |this, _, w, cx| this.publicar(id, w, cx)),
                                ),
                        )
                    })
                    .child(
                        Button::new(("editar-release", id as u64))
                            .ghost()
                            .small()
                            .icon(IconName::Pencil)
                            .tooltip("Editar release")
                            .on_click(cx.listener(move |this, _, w, cx| {
                                this.abrir_formulario(Some(&para_editar), w, cx)
                            })),
                    )
                    .child(
                        Button::new(("eliminar-release", id as u64))
                            .ghost()
                            .small()
                            .icon(IconName::Trash)
                            .tooltip("Eliminar release")
                            .on_click(cx.listener(move |this, _, w, cx| {
                                this.confirmar_eliminar(&para_eliminar, w, cx)
                            })),
                    ),
            )
            .when(!release.notas.trim().is_empty(), |c| {
                c.child(
                    div().text_sm().child(
                        TextView::markdown(("notas-release", id as u64), release.notas.clone())
                            .selectable(true),
                    ),
                )
            })
            .child(self.render_subida(id, cx))
            .map(|c| {
                if release.artefactos.is_empty() {
                    c.child(
                        div()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .child("Sin artefactos en este release todavía."),
                    )
                } else {
                    c.children(
                        release
                            .artefactos
                            .iter()
                            .map(|a| self.render_artefacto(id, a, cx)),
                    )
                }
            })
            .into_any_element()
    }

    /// Zona donde soltar archivos, o el progreso mientras se suben.
    fn render_subida(&self, release_id: i64, cx: &mut Context<Self>) -> AnyElement {
        let zona = v_flex()
            .p_3()
            .gap_2()
            .rounded(cx.theme().radius)
            .border_1()
            .border_dashed()
            .border_color(cx.theme().border);
        if let Some(subida) = self.subidas.get(&release_id) {
            let enviados = subida.enviados.load(Ordering::Relaxed);
            let porcentaje = if subida.total == 0 {
                0.
            } else {
                (enviados as f32 / subida.total as f32 * 100.).min(100.)
            };
            return zona
                .child(
                    div()
                        .text_sm()
                        .truncate()
                        .child(format!("Subiendo {} ({porcentaje:.0}%)…", subida.nombre)),
                )
                .child(Progress::new(("subida", release_id as u64)).value(porcentaje))
                .into_any_element();
        }
        let elegida = self.plataformas.get(&release_id).copied();
        let vista = cx.entity().downgrade();
        let resaltado = cx.theme().primary;
        zona.id(("zona-artefactos", release_id as u64))
            .drag_over::<ExternalPaths>(move |s, _, _, _| s.border_color(resaltado))
            .on_drop(cx.listener(move |this, rutas: &ExternalPaths, w, cx| {
                this.subir(release_id, rutas.paths().to_vec(), w, cx)
            }))
            .child(
                h_flex()
                    .gap_2()
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .text_xs()
                            .text_color(cx.theme().muted_foreground)
                            .child(
                                "Arrastra builds (.aab, .apk, .ipa, .exe, .AppImage, .dmg, .zip, \
                                 capturas o ficha) o súbelos directo.",
                            ),
                    )
                    .child(
                        Button::new(("plataforma", release_id as u64))
                            .outline()
                            .small()
                            .label(elegida.map_or("Auto (por archivo)", Plataforma::etiqueta))
                            .dropdown_caret(true)
                            .dropdown_menu(move |mut menu, _, _| {
                                let opciones = std::iter::once(None)
                                    .chain(Plataforma::TODAS.into_iter().map(Some));
                                for opcion in opciones {
                                    let vista = vista.clone();
                                    menu =
                                        menu.item(
                                            PopupMenuItem::new(opcion.map_or(
                                                "Auto (por archivo)",
                                                Plataforma::etiqueta,
                                            ))
                                            .checked(opcion == elegida)
                                            .on_click(move |_, _, cx| {
                                                vista
                                                    .update(cx, |v, cx| {
                                                        match opcion {
                                                            Some(p) => {
                                                                v.plataformas.insert(release_id, p)
                                                            }
                                                            None => {
                                                                v.plataformas.remove(&release_id)
                                                            }
                                                        };
                                                        cx.notify();
                                                    })
                                                    .ok();
                                            }),
                                        );
                                }
                                menu
                            }),
                    )
                    .child(
                        Button::new(("subir-artefacto", release_id as u64))
                            .outline()
                            .small()
                            .icon(IconName::Upload)
                            .label("Subir")
                            .on_click(cx.listener(move |this, _, w, cx| {
                                this.elegir_archivos(release_id, w, cx)
                            })),
                    ),
            )
            .into_any_element()
    }

    fn render_artefacto(
        &self,
        release_id: i64,
        artefacto: &Artefacto,
        cx: &mut Context<Self>,
    ) -> AnyElement {
        let id = artefacto.id;
        let mut info = format!(
            "{} · {}",
            tamano(artefacto.bytes),
            fecha_local(&artefacto.created_at)
        );
        if let Some(autor) = &artefacto.subido_por {
            info.push_str(&format!(" · {}", autor.nombre));
        }
        let huella: String = artefacto.sha256.chars().take(12).collect();
        info.push_str(&format!(" · SHA-256: {huella}…"));
        let para_descargar = artefacto.clone();
        let para_eliminar = artefacto.clone();
        h_flex()
            .gap_2()
            .pt_2()
            .border_t_1()
            .border_color(cx.theme().border)
            .child(Icon::new(artefacto.plataforma.icono()).small())
            .child(
                v_flex()
                    .flex_1()
                    .min_w_0()
                    .child(
                        h_flex()
                            .gap_2()
                            .child(
                                div()
                                    .min_w_0()
                                    .text_sm()
                                    .font_medium()
                                    .truncate()
                                    .child(artefacto.nombre.clone()),
                            )
                            .child(
                                div()
                                    .flex_none()
                                    .px_2()
                                    .rounded_full()
                                    .bg(cx.theme().muted)
                                    .text_xs()
                                    .child(artefacto.plataforma.etiqueta()),
                            ),
                    )
                    .child(
                        h_flex()
                            .gap_1()
                            .child(
                                div()
                                    .min_w_0()
                                    .text_xs()
                                    .text_color(cx.theme().muted_foreground)
                                    .truncate()
                                    .child(info),
                            )
                            .child(
                                boton_copiar(("copiar-sha", id as u64), artefacto.sha256.clone())
                                    .ghost()
                                    .xsmall()
                                    .tooltip(format!("Copiar SHA-256 de {}", artefacto.nombre)),
                            ),
                    ),
            )
            .child(
                Button::new(("descargar-artefacto", id as u64))
                    .outline()
                    .small()
                    .icon(IconName::Download)
                    .label("Descargar")
                    .loading(self.descargando.contains(&id))
                    .on_click(
                        cx.listener(move |this, _, w, cx| this.descargar(&para_descargar, w, cx)),
                    ),
            )
            .child(
                Button::new(("eliminar-artefacto", id as u64))
                    .ghost()
                    .small()
                    .icon(IconName::Trash)
                    .tooltip("Eliminar artefacto")
                    .on_click(cx.listener(move |this, _, w, cx| {
                        this.confirmar_eliminar_artefacto(release_id, &para_eliminar, w, cx)
                    })),
            )
            .into_any_element()
    }
}

fn boton_copiar(id: impl Into<ElementId>, texto: String) -> Button {
    Button::new(id)
        .small()
        .icon(IconName::Copy)
        .on_click(move |_, window, cx| {
            cx.write_to_clipboard(ClipboardItem::new_string(texto.clone()));
            window.push_notification(Notification::success("Copiado"), cx);
        })
}

fn comando_crear(endpoint: &str) -> String {
    format!(
        "RELEASE_ID=$(curl -sS -X POST \"{endpoint}\" \\\n  \
         -H \"Authorization: Bearer $COSMOFLOW_TOKEN\" \\\n  \
         -H \"Content-Type: application/json\" \\\n  \
         -d '{{\"version\":\"0.19.0\",\"titulo\":\"Release 0.19.0\",\"estado\":\"publicado\"}}' \\\n  \
         | jq -r '.id')"
    )
}

fn comando_subir(endpoint: &str) -> String {
    format!(
        "curl -fS -X POST \"{endpoint}/$RELEASE_ID/artefactos\" \\\n  \
         -H \"Authorization: Bearer $COSMOFLOW_TOKEN\" \\\n  \
         -F \"archivo=@cosmoflow-0.19.0.aab\""
    )
}

impl Render for ReleasesView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let filtros = std::iter::once(None).chain(Estado::TODOS.into_iter().map(Some));
        let cabecera = v_flex()
            .gap_2()
            .child(
                h_flex()
                    .gap_2()
                    .items_start()
                    .child(
                        v_flex()
                            .flex_1()
                            .min_w_0()
                            .child(div().text_lg().font_semibold().child("Builds y releases"))
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(cx.theme().muted_foreground)
                                    .child(
                                        "Aloja aquí los paquetes compilados, instaladores, \
                                             capturas y fichas de despliegue del proyecto.",
                                    ),
                            ),
                    )
                    .child(
                        Button::new("guia-ci")
                            .outline()
                            .small()
                            .icon(IconName::Terminal)
                            .label("API / CI")
                            .on_click(cx.listener(|this, _, w, cx| this.abrir_guia(w, cx))),
                    )
                    .child(
                        Button::new("nuevo-release")
                            .primary()
                            .small()
                            .icon(IconName::Plus)
                            .label("Nuevo release")
                            .on_click(
                                cx.listener(|this, _, w, cx| this.abrir_formulario(None, w, cx)),
                            ),
                    ),
            )
            .child(
                h_flex()
                    .gap_1p5()
                    .children(filtros.enumerate().map(|(i, filtro)| {
                        Button::new(("filtro-release", i as u64))
                            .small()
                            .label(filtro.map_or("Todos los estados", Estado::etiqueta))
                            .when(self.filtro == filtro, |b| b.primary())
                            .when(self.filtro != filtro, |b| b.outline())
                            .on_click(
                                cx.listener(move |this, _, w, cx| this.filtrar(filtro, w, cx)),
                            )
                    })),
            );

        let cuerpo = v_flex()
            .id("lista-releases")
            .flex_1()
            .min_h_0()
            .overflow_y_scroll()
            .gap_3()
            .when_some(self.error.clone(), |d, e| {
                d.child(Alert::error("error-releases", e)).child(
                    h_flex().child(
                        Button::new("reintentar-releases")
                            .ghost()
                            .small()
                            .label("Reintentar")
                            .on_click(cx.listener(|this, _, w, cx| this.cargar(w, cx))),
                    ),
                )
            })
            .map(|d| {
                if self.releases.is_empty() {
                    if self.cargando {
                        d.child(Spinner::new())
                    } else if self.error.is_some() {
                        d
                    } else {
                        let titulo = match self.filtro {
                            Some(e) => format!("Sin releases en estado «{}»", e.etiqueta()),
                            None => "Todavía no hay builds en este proyecto".into(),
                        };
                        d.child(
                            v_flex()
                                .py_8()
                                .gap_2()
                                .items_center()
                                .child(Icon::new(IconName::Package))
                                .child(div().font_medium().child(titulo))
                                .child(
                                    div()
                                        .text_sm()
                                        .text_color(cx.theme().muted_foreground)
                                        .child(
                                            "Crea el primer release para subir el .aab, .apk, \
                                             instaladores o recursos de despliegue directamente \
                                             a Cosmoflow.",
                                        ),
                                )
                                .child(
                                    Button::new("primer-release")
                                        .primary()
                                        .small()
                                        .icon(IconName::Plus)
                                        .label("Crear primer release")
                                        .on_click(cx.listener(|this, _, w, cx| {
                                            this.abrir_formulario(None, w, cx)
                                        })),
                                ),
                        )
                    }
                } else {
                    let filas: Vec<AnyElement> = self
                        .releases
                        .iter()
                        .map(|r| self.render_release(r, cx))
                        .collect();
                    d.children(filas)
                }
            });

        v_flex().size_full().gap_3().child(cabecera).child(cuerpo)
    }
}

struct FormRelease {
    base: String,
    id: Option<i64>,
    version: Entity<InputState>,
    titulo: Entity<InputState>,
    notas: Entity<TextareaState>,
    estado: Estado,
    guardando: bool,
    error: Option<SharedString>,
    vista: WeakEntity<ReleasesView>,
}

impl FormRelease {
    fn new(
        base: String,
        existente: Option<&Release>,
        vista: WeakEntity<ReleasesView>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let version = cx.new(|cx| {
            let mut s = InputState::new(window, cx).placeholder("0.19.0");
            if let Some(r) = existente {
                s.set_value(r.version.clone(), window, cx);
            }
            s
        });
        let titulo = cx.new(|cx| {
            let mut s =
                InputState::new(window, cx).placeholder("Release para Google Play y escritorio");
            if let Some(r) = existente {
                s.set_value(r.titulo.clone(), window, cx);
            }
            s
        });
        let notas = cx.new(|cx| {
            let mut s = TextareaState::new(window, cx)
                .soft_wrap(true)
                .placeholder("- Qué cambió en este build\n- Instrucciones de despliegue");
            if let Some(r) = existente {
                s.set_value(r.notas.clone(), window, cx);
            }
            s
        });
        Self {
            base,
            id: existente.map(|r| r.id),
            version,
            titulo,
            notas,
            estado: existente.map(|r| r.estado).unwrap_or_default(),
            guardando: false,
            error: None,
            vista,
        }
    }

    fn enviar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.guardando {
            return;
        }
        let version = self.version.read(cx).value().to_string();
        let titulo = self.titulo.read(cx).value().to_string();
        let notas = self.notas.read(cx).value().to_string();
        if let Err(e) = validar(&version, &titulo, &notas) {
            self.error = Some(e.into());
            cx.notify();
            return;
        }
        let cuerpo = json!({
            "version": version.trim(),
            "titulo": titulo.trim(),
            "notas": notas,
            "estado": self.estado.valor(),
        });
        self.guardando = true;
        self.error = None;
        cx.notify();
        let api = crate::api(cx);
        let id = self.id;
        let ruta = match id {
            Some(id) => format!("{}/{id}", self.base),
            None => self.base.clone(),
        };
        let vista = self.vista.clone();
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    match id {
                        Some(_) => api.put::<Value>(&ruta, cuerpo),
                        None => api.post::<Value>(&ruta, cuerpo),
                    }
                })
                .await;
            this.update_in(cx, |this, window, cx| match r {
                Ok(_) => {
                    let aviso = if id.is_some() {
                        "Release actualizado"
                    } else {
                        "Release creado"
                    };
                    window.close_dialog(cx);
                    window.push_notification(Notification::success(aviso), cx);
                    vista.update(cx, |v, cx| v.cargar(window, cx)).ok();
                }
                Err(e) => {
                    this.guardando = false;
                    window.push_notification(Notification::error(e.mensaje), cx);
                    cx.notify();
                }
            })
            .ok();
        })
        .detach();
    }
}

impl Render for FormRelease {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let campo = |etiqueta: &'static str, cx: &App| {
            v_flex().gap_1().child(
                div()
                    .text_xs()
                    .font_medium()
                    .text_color(cx.theme().muted_foreground)
                    .child(etiqueta),
            )
        };
        v_flex()
            .gap_3()
            .child(
                div()
                    .text_sm()
                    .text_color(cx.theme().muted_foreground)
                    .child("Agrupa aquí los binarios, instaladores y recursos de una versión."),
            )
            .when_some(self.error.clone(), |d, e| {
                d.child(Alert::error("error-form-release", e))
            })
            .child(campo("Versión", cx).child(Input::new(&self.version)))
            .child(
                campo("Estado", cx).child(h_flex().gap_1p5().children(
                    Estado::TODOS.into_iter().enumerate().map(|(i, estado)| {
                        Button::new(("estado-release", i as u64))
                            .small()
                            .label(estado.etiqueta())
                            .when(self.estado == estado, |b| b.primary())
                            .when(self.estado != estado, |b| b.outline())
                            .on_click(cx.listener(move |this, _, _, cx| {
                                this.estado = estado;
                                cx.notify();
                            }))
                    }),
                )),
            )
            .child(campo("Título (opcional)", cx).child(Input::new(&self.titulo)))
            .child(
                campo("Notas de versión (Markdown)", cx)
                    .child(div().h(px(120.)).child(Textarea::new(&self.notas).h_full())),
            )
    }
}

#[cfg(test)]
mod tests {
    use super::{Estado, Release, nombre_seguro, ruta_listado, ruta_releases, tamano, validar};

    #[test]
    fn el_nombre_propuesto_no_sale_del_directorio() {
        assert_eq!(nombre_seguro("app.apk"), "app.apk");
        assert_eq!(nombre_seguro("../../.bashrc"), ".bashrc");
        assert_eq!(nombre_seguro(r"C:\x\app.exe"), "app.exe");
        assert_eq!(nombre_seguro("a/.."), "artefacto");
        assert_eq!(nombre_seguro("a\u{0}b.zip"), "ab.zip");
        assert_eq!(nombre_seguro(""), "artefacto");
    }

    #[test]
    fn rutas_y_filtro() {
        let base = ruta_releases(4, 3);
        assert_eq!(base, "/organizaciones/4/proyectos/3/releases");
        assert_eq!(ruta_listado(&base, None), base);
        assert_eq!(
            ruta_listado(&base, Some(Estado::Publicado)),
            format!("{base}?estado=publicado")
        );
    }

    #[test]
    fn valida_como_la_web() {
        assert!(validar(" 1.2.0+build-3 ", "", "").is_ok());
        assert!(validar("", "", "").is_err());
        assert!(validar("v 1", "", "").is_err());
        assert!(validar(&"1".repeat(65), "", "").is_err());
        assert!(validar("1", &"t".repeat(151), "").is_err());
    }

    #[test]
    fn decodifica_release_y_formatea_tamanos() {
        let r: Release = serde_json::from_value(serde_json::json!({
            "id": 1, "version": "1.0", "titulo": "", "notas": "", "estado": "publicado",
            "publicadoEn": null, "createdAt": "2026-01-01T00:00:00Z", "creadoPor": null,
            "artefactos": [{
                "id": 2, "nombre": "a.apk", "plataforma": "nueva", "bytes": 5, "sha256": "ab",
                "url": "/api/x", "subidoPor": null, "createdAt": "2026-01-01T00:00:00Z"
            }]
        }))
        .unwrap();
        assert_eq!(r.estado, Estado::Publicado);
        assert_eq!(r.artefactos[0].plataforma.etiqueta(), "Otro");
        assert_eq!(tamano(1536), "1.5 KB");
        assert_eq!(tamano(1_572_864), "1.50 MB");
    }
}
