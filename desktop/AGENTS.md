# Reglas de Desktop — Rust + GPUI (Cosmoflow)

> Parte del monorepo Cosmoflow. Para reglas generales del monorepo y convenciones de idioma ver `../AGENTS.md`.

## Qué es

Cliente de escritorio **nativo** en Rust con [GPUI Kit](https://gpui-kit.com) (`gpui-kit`: GPUI de Zed + componentes estilo shadcn, renderizado por GPU). No hay WebView: habla con la API REST del backend igual que la app móvil.

- **Backend:** por defecto `https://cosmoflow.saasil.mx/api`. Para desarrollo local: `COSMOFLOW_API_URL=http://localhost:3000/api pnpm dev:desktop`.
- **Sesión:** cabecera `X-Client-Platform: mobile` (el backend devuelve el refresh token en el cuerpo). El refresh token va al llavero del sistema (`keyring`: Keychain, Credential Manager, Secret Service); el access token solo vive en memoria. Un 401 renueva una vez y reintenta (`src/api.rs`).
- **Google:** redirección a loopback (RFC 8252, `src/google.rs`). La app escucha en `127.0.0.1:<puerto libre>/<nonce>`, abre `/api/auth/google?escritorio=<puerto>-<nonce>` en el navegador y el backend (`GoogleController`) redirige ahí con el refresh token. No hace falta registrar un esquema `cosmoflow://` en el sistema ni tocar la consola de Google.
- Registro, recuperar contraseña y todo lo que aún no es nativo se abre en la web (comando "Abrir en la web").

## Stack

| Pieza | Crate | Por qué |
| --- | --- | --- |
| UI | `gpui-kit` (fijado con `=`) | Una sola dependencia: GPUI + componentes (Sidebar, Command, Input, Dialog, TextView markdown, listas virtuales) + iconos Lucide. |
| HTTP | `ureq` (bloqueante, rustls) | Sin runtime tokio. Se llama siempre dentro de `cx.background_spawn`, nunca en el hilo de la UI. |
| Secretos | `keyring` | Llavero nativo de cada sistema. |
| Enlaces | `open` | Abrir la web en el navegador del sistema. |
| D-Bus y portales (solo Linux) | `zbus`, `ashpd`, `async-channel`, `futures-util` | Ya venían con GPUI (portales, accesibilidad): instancia única, enlaces, búsqueda de GNOME y atajo global sin crates nuevos en el `Cargo.lock`. |

## Estructura

```text
desktop/
├── Cargo.toml / Cargo.lock
├── icons/              # iconos para los instaladores
├── fuentes/            # Inter estática (la misma de la web), embebida en el binario
├── .agents/skills/     # gpui-kit y gpui-kit-design-guides (oficiales de longbridge/gpui-kit)
└── src/
    ├── main.rs         # arranque, ventana, ApiGlobal
    ├── api.rs          # cliente HTTP + sesión
    ├── modelos.rs      # DTOs del backend (solo los campos usados)
    ├── app.rs          # raíz: cargando → login → espacio
    ├── login.rs        # login + verificación en dos pasos
    ├── espacio.rs      # sidebar, atajos y paleta de comandos (Ctrl/Cmd+K)
    ├── tarea_rapida.rs # ventanita «Tarea rápida» (solo título) que abre el atajo global
    ├── editor_tarea.rs # editor completo de tareas (panel lateral), reutilizado en Inicio y Organizaciones
    ├── preferencias.rs # ajustes locales del equipo (tamaño de letra, tema, ancho de paneles) en <config del SO>/cosmoflow/preferencias.json
    ├── sistema/        # integración con el SO: avisos nativos con botones (Completar, Posponer un día), enlaces `cosmoflow://` e insignia
    │   └── linux.rs    # D-Bus: instancia única, `.desktop` propio, búsqueda de GNOME, insignia del dock
    └── <capacidad>.rs  # una vista por capacidad (inicio = Pendientes, tareas, notas/, calendario, recordatorios, organizaciones/, notificaciones, tags, plantillas, papelera, perfil)
```

Un archivo (o carpeta) por **capacidad**, no carpetas globales `views/`/`models/`. Si una capacidad crece mucho, pasa a `src/<capacidad>/`.

## Reglas

- **Lee las skills `gpui-kit` (Coding Guides) y `gpui-kit-design-guides` antes de tocar UI.** Nunca inventes una API: busca la firma real en `~/.cargo/registry/src/*/gpui-component-0.11.0/` o `gpui-base-*`.
- Importa `use gpui_kit::component::*; use gpui_kit::*;`. Iconos: `gpui_kit::assets::IconName` (catálogo Lucide completo).
- Las vistas de sección se crean al visitarlas por primera vez (`Espacio::vista`); solo Inicio y Notificaciones (contador de la campana) arrancan con el espacio.
- E/S siempre en `cx.background_spawn`; actualiza la entidad en `this.update(...)` y llama a `cx.notify()` una vez. Estados explícitos de carga, vacío y error en cada vista.
- Errores de acciones → `window.push_notification(Notification::error(..))`; errores de carga → `Alert` en la vista.
- IDs de elementos repetidos con el id de dominio (`("tarea", id)`), nunca con el índice.
- Paridad con móvil: cada pantalla ofrece las mismas opciones que `mobile/lib/modules/<capacidad>` con diseño de escritorio (maestro-detalle, paneles, atajos).
- Atajos: `Ctrl`/`Cmd` + `1`–`7` secciones (`7` recordatorios), `,` configuración, `K` paleta, `N` nueva tarea, `R` recargar; «Atrás» con `Alt+←` (`Cmd+[` en macOS) o el botón de la barra superior (`espacio.rs`). Global del sistema (Linux): `Ctrl+Alt+N` tarea rápida. Un comando nuevo va en la paleta y, si es frecuente, con atajo.
- El sidebar de la app se ve siempre. Perfil y Configuración son pestañas (Cuenta, Seguridad, Apariencia, Notificaciones, Acerca de) de `PerfilView`, no una pantalla aparte.
- «Atrás» recorre el historial de secciones de `Espacio`; si la sección tiene un detalle abierto (proyecto o equipo en Organizaciones), lo cierra primero.
- Textos de UI y código en español (ver `../AGENTS.md`).

## Operación

- **Requisitos (Linux):** Rust (rustup) y `sudo apt install gcc g++ clang libfontconfig-dev libwayland-dev libxkbcommon-x11-dev libx11-xcb-dev libssl-dev libzstd-dev libvulkan1` más un driver Vulkan (Mesa). macOS: Xcode. Windows: MSVC + Windows SDK (y opcionalmente Inno Setup 6 para el instalador `.exe`).
- **Dependencias Rust:** `cargo add <crate>@=<versión>` dentro de `desktop/` (versión exacta). `gpui-kit` fija su GPUI; súbelo con cuidado y revisa su changelog.
- **Comandos (desde la raíz):** `pnpm dev:desktop`, `pnpm build:desktop` (compila `--release --locked` y genera los paquetes en `desktop/dist/`), `pnpm --filter desktop check` (fmt + clippy `-D warnings` + tests).
- **Empaquetado (`desktop/scripts/empaquetar.sh`):** se optó por un script nativo (siguiendo `gpui-kit.com/docs/packaging.md`) en lugar de `cargo-packager` para evitar dependencias extra y mantener control directo sobre cada formato:
  - **Linux:** solo `Cosmoflow-<versión>-<uname -m>.AppImage` (con `.desktop` e iconos de `desktop/icons/`). Usa `appimagetool` del PATH, de `$APPIMAGETOOL` o lo descarga del release oficial de AppImage.
  - **macOS:** `.app` (con `CFBundleIdentifier` `com.cosmoflow.desktop` e `icon.icns`) dentro de `.dmg`.
  - **Windows:** `.zip` portable con `cosmoflow.exe` e instalador Inno Setup (`scripts/instalador.iss`, si `ISCC.exe` está disponible). `build.rs` embebe `icons/icon.ico` en el `.exe` usando `rc.exe` del Windows SDK sin crates adicionales.
  - Acepta `--sin-compilar` si el binario ya existe en `target/release/`.
- **CI y releases (`.github/workflows/desktop.yml`):** en `push`/`pull_request` sobre `desktop/**` ejecuta `cargo fmt --check`, `cargo clippy --all-targets --locked -- -D warnings` y `cargo test --locked` en Ubuntu. En tags `v*` valida que `package.json`, `desktop/Cargo.toml` y el tag coinciden, compila y empaqueta en matriz (`ubuntu-24.04`, `macos-15`, `windows-2022`) y adjunta los artefactos al Release de GitHub; también se puede lanzar a mano con `workflow_dispatch`.
- **Versión:** `pnpm version:bump` actualiza también `Cargo.toml`.
- **Actualización automática (`src/actualizaciones.rs`):** al arrancar consulta el último Release; en Linux (AppImage, variable `APPIMAGE`) descarga la nueva y sustituye el archivo, en Windows descarga el instalador y lo ejecuta con `/VERYSILENT` al pulsar «Reiniciar». macOS y copias sin AppImage solo avisan con enlace de descarga. Los nombres de los assets que genera `empaquetar.sh` son el contrato con el actualizador.
- **Recursos (`src/recursos.rs`):** `Assets` de gpui-kit solo trae ~100 iconos; cualquier `IconName` nuevo se añade a `icon_assets!` (un test falla si falta). La fuente es Inter (`fuentes/`, generada del woff2 de la web, licencia OFL).
- **Integración Linux/GNOME (`src/sistema/linux.rs`):** la app reclama `com.cosmoflow.desktop` en el bus de sesión; un segundo proceso (`cosmoflow cosmoflow://tarea/42`) le pasa el enlace por D-Bus (`com.cosmoflow.Desktop1.Abrir`) y termina. Enlaces: `cosmoflow://tarea/<id>`, `cosmoflow://nota/<id>`, `cosmoflow://tarea/nueva` y `cosmoflow://tarea/rapida` (ventanita, sin traer la principal). Atajo global `Ctrl+Alt+N` → tarea rápida, por el portal `GlobalShortcuts` (GNOME 48+; la app se registra con `register_host_app` y GNOME pide confirmarlo la primera vez). La ventana principal no recibe el foco desde fuera en Wayland (GPUI no acepta tokens de activación externos), por eso el atajo abre una ventana nueva. Desde la AppImage (`APPIMAGE`) instala en `~/.local/share` el lanzador `com.cosmoflow.desktop.desktop` (manejador de `x-scheme-handler/cosmoflow`, acción «Nueva tarea» en el menú del dock), el icono y el proveedor de búsqueda de GNOME (`org.gnome.Shell.SearchProvider2`: tareas y notas personales, solo con la app abierta). GNOME solo lee proveedores de `XDG_DATA_DIRS`, así que el `.ini` va al primero dentro del `HOME` (el de Flatpak). La insignia de no leídas usa `com.canonical.Unity.LauncherEntry` (Ubuntu Dock / Dash to Dock). El `app_id` de Wayland y el `StartupWMClass` son `com.cosmoflow.desktop`.
- La primera compilación tarda (GPUI es grande); las siguientes son incrementales.
