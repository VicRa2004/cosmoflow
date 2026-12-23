//! Foto o iniciales de organizaciones y equipos (`AvatarOrganizacion` en la web) y los botones
//! para cambiarla. La imagen es privada: se descarga con la sesión y se guarda en memoria.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use gpui_kit::assets::IconName;
use gpui_kit::component::ActiveTheme;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::notification::Notification;
use gpui_kit::component::*;
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::*;
use serde_json::Value;

use crate::organizaciones::parsear_color_hex;

/// `AVATAR_ORGANIZACION_MAX_BYTES` y `AVATAR_EQUIPO_MAX_BYTES` del backend.
const MAX_BYTES: u64 = 2 * 1024 * 1024;

enum Imagen {
    Cargando,
    Lista(Arc<Image>),
    /// Se reintenta pasado un rato (p. ej. al recuperar la red).
    Fallo(Instant),
}

/// Por URL: el backend le cambia el `?v=` cuando cambia la foto.
#[derive(Default)]
struct Cache(HashMap<String, Imagen>);

impl Global for Cache {}

fn imagen(url: &str, cx: &mut App) -> Option<Arc<Image>> {
    match cx.default_global::<Cache>().0.get(url) {
        Some(Imagen::Lista(imagen)) => return Some(imagen.clone()),
        Some(Imagen::Cargando) => return None,
        Some(Imagen::Fallo(cuando)) if cuando.elapsed() < Duration::from_secs(60) => return None,
        _ => {}
    }
    let url = url.to_string();
    cx.default_global::<Cache>()
        .0
        .insert(url.clone(), Imagen::Cargando);
    let api = crate::api(cx);
    let ruta = url.strip_prefix("/api").unwrap_or(&url).to_string();
    cx.spawn(async move |cx| {
        let bytes = cx
            .background_spawn(async move { api.descargar_archivo(&ruta) })
            .await;
        cx.update(|cx| {
            let estado = bytes
                .ok()
                .and_then(|b| formato(&b).map(|f| Imagen::Lista(Arc::new(Image::from_bytes(f, b)))))
                .unwrap_or_else(|| Imagen::Fallo(Instant::now()));
            cx.default_global::<Cache>().0.insert(url, estado);
            cx.refresh_windows();
        });
    })
    .detach();
    None
}

/// Los tres formatos que admite el backend, por su contenido.
fn formato(bytes: &[u8]) -> Option<ImageFormat> {
    if bytes.starts_with(b"\x89PNG") {
        Some(ImageFormat::Png)
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        Some(ImageFormat::Jpeg)
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some(ImageFormat::Webp)
    } else {
        None
    }
}

/// «Acme Corp» → «AC».
fn iniciales(nombre: &str) -> String {
    nombre
        .split_whitespace()
        .take(2)
        .filter_map(|p| p.chars().next())
        .flat_map(char::to_uppercase)
        .collect()
}

/// Foto, o iniciales sobre su color si no hay (o aún no ha llegado).
pub fn avatar(
    url: Option<&str>,
    nombre: &str,
    color: Option<&str>,
    lado: Pixels,
    cx: &mut App,
) -> Div {
    let foto = url.and_then(|url| imagen(url, cx));
    let base = div()
        .size(lado)
        .flex_shrink_0()
        .rounded_full()
        .overflow_hidden()
        .flex()
        .items_center()
        .justify_center()
        .text_size(lado * 0.38)
        .font_semibold();
    if let Some(foto) = foto {
        return base.child(
            img(foto)
                .size(lado)
                .rounded_full()
                .object_fit(ObjectFit::Cover),
        );
    }
    base.map(|d| match parsear_color_hex(color) {
        Some(c) => d.bg(c).text_color(gpui_kit::white()),
        None => d
            .bg(cx.theme().muted)
            .text_color(cx.theme().muted_foreground),
    })
    .child(iniciales(nombre))
}

/// Cambió la foto en el servidor: hay que recargar donde se muestre.
pub struct AvatarCambiado;

/// Vista previa con «Subir imagen»/«Cambiar» y «Quitar imagen». Solo para quien puede editar.
pub struct ControlesAvatar {
    /// `/organizaciones/{id}/avatar` o `/organizaciones/{id}/equipos/{id}/avatar`.
    pub ruta: String,
    url: Option<String>,
    nombre: String,
    color: Option<String>,
    ocupado: bool,
}

impl EventEmitter<AvatarCambiado> for ControlesAvatar {}

impl ControlesAvatar {
    pub fn new(ruta: String, url: Option<String>, nombre: String, color: Option<String>) -> Self {
        Self {
            ruta,
            url,
            nombre,
            color,
            ocupado: false,
        }
    }

    /// Pone al día lo que se muestra con lo recién cargado.
    pub fn actualizar(
        &mut self,
        url: Option<String>,
        nombre: String,
        color: Option<String>,
        cx: &mut Context<Self>,
    ) {
        if !self.ocupado && (&self.url, &self.nombre, &self.color) != (&url, &nombre, &color) {
            (self.url, self.nombre, self.color) = (url, nombre, color);
            cx.notify();
        }
    }

    fn elegir(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let seleccion = cx.prompt_for_paths(PathPromptOptions {
            files: true,
            directories: false,
            multiple: false,
            prompt: Some("Elige una imagen PNG, JPEG o WebP".into()),
        });
        cx.spawn_in(window, async move |this, cx| {
            let error = match seleccion.await {
                Ok(Ok(Some(rutas))) => {
                    if let Some(archivo) = rutas.into_iter().next() {
                        this.update_in(cx, |this, window, cx| {
                            this.enviar(Some(archivo), window, cx)
                        })
                        .ok();
                    }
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

    /// Sube `archivo` o, sin él, quita la foto.
    fn enviar(&mut self, archivo: Option<PathBuf>, window: &mut Window, cx: &mut Context<Self>) {
        if self.ocupado {
            return;
        }
        if let Some(archivo) = &archivo
            && std::fs::metadata(archivo).is_ok_and(|m| m.len() > MAX_BYTES)
        {
            window.push_notification(Notification::error("El archivo supera los 2 MB"), cx);
            return;
        }
        self.ocupado = true;
        cx.notify();
        let api = crate::api(cx);
        let ruta = self.ruta.clone();
        cx.spawn_in(window, async move |this, cx| {
            let r = cx
                .background_spawn(async move {
                    match archivo {
                        Some(archivo) => api.reemplazar_archivo::<Value>(&ruta, &archivo),
                        None => {
                            api.delete(&ruta)?;
                            Ok(Value::Null)
                        }
                    }
                })
                .await;
            this.update_in(cx, |this, window, cx| {
                this.ocupado = false;
                match r {
                    Ok(v) => {
                        this.url = v["avatarUrl"].as_str().map(Into::into);
                        cx.emit(AvatarCambiado);
                    }
                    Err(e) => window.push_notification(Notification::error(e.mensaje), cx),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }
}

impl Render for ControlesAvatar {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let vista_previa = avatar(
            self.url.as_deref(),
            &self.nombre,
            self.color.as_deref(),
            px(64.),
            cx,
        );
        h_flex()
            .gap_3()
            .child(vista_previa)
            .child(
                Button::new("subir-avatar")
                    .outline()
                    .small()
                    .icon(IconName::Upload)
                    .label(if self.url.is_some() {
                        "Cambiar"
                    } else {
                        "Subir imagen"
                    })
                    .loading(self.ocupado)
                    .disabled(self.ocupado)
                    .on_click(cx.listener(|this, _, w, cx| this.elegir(w, cx))),
            )
            .when(self.url.is_some(), |d| {
                d.child(
                    Button::new("quitar-avatar")
                        .ghost()
                        .small()
                        .icon(IconName::Trash)
                        .tooltip("Quitar imagen")
                        .disabled(self.ocupado)
                        .on_click(cx.listener(|this, _, w, cx| this.enviar(None, w, cx))),
                )
            })
    }
}

#[cfg(test)]
mod tests {
    use super::{formato, iniciales};
    use gpui_kit::ImageFormat;

    #[test]
    fn iniciales_como_la_web() {
        assert_eq!(iniciales("  acme corp sl "), "AC");
        assert_eq!(iniciales("Demo"), "D");
        assert_eq!(iniciales(""), "");
    }

    #[test]
    fn reconoce_los_formatos_admitidos() {
        assert_eq!(formato(b"\x89PNG\r\n"), Some(ImageFormat::Png));
        assert_eq!(formato(b"RIFF....WEBPVP8 "), Some(ImageFormat::Webp));
        assert_eq!(formato(b"<svg>"), None);
    }
}
