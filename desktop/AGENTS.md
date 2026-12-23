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
    ├── api.rs          # cliente HTTP + sesión (y entrada al modo sin conexión)
    ├── offline.rs      # copia local de lecturas + cola de cambios sin conexión
    ├── eventos.rs      # tiempo real: stream `GET /api/eventos` (SSE) y aviso a las vistas
    ├── modelos.rs      # DTOs del backend (solo los campos usados)
    ├── tareas/duplicar.rs # «Duplicar» tarea (permiso `tareas:crear`; necesita red)
    ├── arrastre_tareas.rs # arrastrar tareas (tablero, calendario, línea de tiempo): reglas, fechas y guardado optimista
    ├── filtros_tareas.rs # filtros de Pendientes y Tareas: su query, el catálogo de organizaciones y el selector
    ├── app.rs          # raíz: cargando → login → espacio
    ├── login.rs        # login + verificación en dos pasos
    ├── espacio.rs      # sidebar (Personal, organización activa, proyectos fijados), atajos y navegación entre secciones
    ├── paleta.rs       # paleta (Ctrl/Cmd+K): comandos y búsqueda global (`GET /api/busqueda`) de tareas, notas, proyectos y equipos
    ├── tarea_rapida.rs # ventanita «Tarea rápida» (solo título) que abre el atajo global
    ├── editor_tarea.rs # editor completo de tareas (panel lateral), reutilizado en Inicio y Organizaciones
    ├── conversacion_tarea.rs # comentarios (respuestas, editar los propios, menciones `@`) y actividad paginada bajo el detalle de tarea (Pendientes y Tareas)
    ├── avatares.rs     # foto o iniciales de organizaciones y equipos (privada: se baja con la sesión) y botones para cambiarla
    ├── vistas_tareas.rs # lista, tablero, calendario y línea de tiempo de las tareas de una organización o proyecto
    ├── metricas.rs     # métricas (`GET /api/tareas/metricas`): sección personal y pestaña de la organización
    ├── mover_tarea.rs  # «Mover tarea» personal a organización, equipo o proyecto (RN-45, sin vuelta atrás)
    ├── preferencias.rs # ajustes locales del equipo (tamaño de letra, tema, ancho de paneles, organización activa y vista de cada proyecto) en <config del SO>/cosmoflow/preferencias.json
    ├── sistema/        # integración con el SO: avisos nativos con botones (Completar, Posponer un día), enlaces `cosmoflow://` e insignia
    │   └── linux.rs    # D-Bus: instancia única, `.desktop` propio, búsqueda de GNOME, insignia del dock
    ├── organizaciones/ # pestañas de la organización y página de proyecto; `releases.rs` son sus «Builds» (artefactos directos a disco, sin copia sin conexión)
    ├── notas/          # lista o cuadrícula de carpetas con arrastre (`explorador.rs`), `historial.rs` (versiones), `importar.rs` (vault de Obsidian) y `wikilinks.rs` (`[[Título]]`; las notas que enlazan salen en el detalle). La misma `NotasView` sirve para lo personal y para un proyecto (`Ambito`)
    └── <capacidad>.rs  # una vista por capacidad (inicio = Pendientes, tareas, notas/, calendario, recordatorios, organizaciones/, notificaciones, tags, plantillas, papelera, perfil)
```

Un archivo (o carpeta) por **capacidad**, no carpetas globales `views/`/`models/`. Si una capacidad crece mucho, pasa a `src/<capacidad>/`.

## Reglas

- **Lee las skills `gpui-kit` (Coding Guides) y `gpui-kit-design-guides` antes de tocar UI.** Nunca inventes una API: busca la firma real en `~/.cargo/registry/src/*/gpui-component-1.0.0/` o `gpui-base-*`.
- Importa `use gpui_kit::component::*; use gpui_kit::*;`. Iconos: `gpui_kit::assets::IconName` (catálogo Lucide completo).
- Las vistas de sección se crean al visitarlas por primera vez (`Espacio::vista`); solo Inicio, Notificaciones (contador de la campana) y Organizaciones (alimenta el sidebar) arrancan con el espacio.
- Los proyectos fijados viven en la cuenta (`/api/preferencias`, máximo 5 por organización, compartidos con web y móvil); el `PUT` sustituye el mapa entero, así que se lee justo antes de escribir (`organizaciones/datos.rs`).
- E/S siempre en `cx.background_spawn`; actualiza la entidad en `this.update(...)` y llama a `cx.notify()` una vez. Estados explícitos de carga, vacío y error en cada vista.
- Errores de acciones → `window.push_notification(Notification::error(..))`; errores de carga → `Alert` en la vista.
- IDs de elementos repetidos con el id de dominio (`("tarea", id)`), nunca con el índice.
- Paridad con móvil: cada pantalla ofrece las mismas opciones que `mobile/lib/modules/<capacidad>` con diseño de escritorio (maestro-detalle, paneles, atajos).
- Atajos: `Ctrl`/`Cmd` + `1`–`7` secciones (`7` recordatorios), `,` configuración, `K` paleta, `N` nueva tarea, `R` recargar; «Atrás» con `Alt+←` (`Cmd+[` en macOS) o el botón de la barra superior (`espacio.rs`). Global del sistema (Linux): `Ctrl+Alt+N` tarea rápida. Un comando nuevo va en la paleta y, si es frecuente, con atajo.
- Una nota compartida siempre es de un proyecto (RN-33): se ven en la pestaña «Notas» de la organización (`organizaciones/notas.rs`), y una abierta desde la búsqueda global o un enlace salta allí (`NotaDeProyecto`). Las acciones se ocultan según `/permisos/mios`, como en la web.
- El sidebar de la app se ve siempre. Perfil y Configuración son pestañas (Cuenta, Seguridad, Apariencia, Notificaciones, Acerca de) de `PerfilView`, no una pantalla aparte.
- Arrastres: no uses `can_drop` (al rechazar, gpui no repinta y la sombra se queda); decide en `drag_over` y `on_drop`. Los cambios optimistas van en `EnVuelo` para que una recarga no los pise.
- «Atrás» recorre el historial de secciones de `Espacio`; si la sección tiene un detalle abierto (proyecto o equipo en Organizaciones), lo cierra primero.
- Textos de UI y código en español (ver `../AGENTS.md`).

## Tiempo real (`src/eventos.rs`)

Como `useEventosEnVivo` de la web: cada evento `cambio` solo trae el recurso (`tareas`, `notificaciones`, `notas`, `recordatorios`) y al conectar o reconectar se avisan los cuatro. Lo lee un hilo propio con su agente `ureq` (60 s sin datos = conexión muerta; reintento a los 5 s); soltar `Escucha` corta el socket al momento. Las ráfagas se agrupan (300 ms).

- Una vista que dependa de un recurso se suscribe con `eventos::al_cambiar` en su constructor (así solo se recargan las ya creadas; en `notas/` y `organizaciones/`, desde su `tiempo_real.rs`).
- La recarga por evento es silenciosa: sin `cargando`, sin borrar errores de acción ni tocar selección, formularios o el texto a medias, y solo lee (no escribe, así que no hace bucle con la cola sin conexión). Si el detalle abierto en lectura no viene en el listado (cuadrícula, filtro, paginación), se pide aparte (`notas/tiempo_real.rs`): editar sobre una copia vieja pisaría el cambio remoto.

## Sin conexión (`src/offline.rs`)

Equivalente a `mobile/lib/core/offline`, pero dentro de `Api`, transparente para las vistas:

- **Lecturas:** cada `GET` correcto se guarda (hasta 300 rutas; las búsquedas no). Sin red se sirve lo guardado; una búsqueda sin red filtra el listado guardado. `/tareas` y `/tareas/pendientes` con filtros u `orden` se recalculan sobre el listado guardado del mismo contexto (mismas reglas que el backend), incluida la cola. Si la ruta filtrada está guardada, manda la copia más reciente de las dos (`turnos`) y de la otra solo se toma lo que tiene cambios en cola (o lo que el listado cortado a 100 no trae). Al entrar y al recuperar la red, `Api::precargar` descarga las rutas por defecto de cada sección.
- **Solo con red:** la búsqueda global, abrir una nota por id, su historial, sus enlaces entrantes y seguir un wikilink. No se guardan `/notas/{id}…` ni sus subrutas: sus ids se confundirían con los de las notas al pintar la cola encima. La cuadrícula sí funciona (`/notas/indice`), pero ese índice no trae contenido.
- **Escrituras:** sin red, `POST /tareas|/notas|/carpetas` y `PUT`/`DELETE` de `/<entidad>/{id}` **personales** se encolan (compactadas como en móvil) y se pintan encima de las lecturas. Lo creado sin red tiene id negativo hasta sincronizar. Lo de organización, equipo o proyecto sigue necesitando red; las notas y carpetas de proyecto ni siquiera se guardan en la copia.
- **Sincronización:** `Api::sincronizar` envía la cola en orden (con `Idempotency-Key`), traduce ids locales (`carpetaId`, `padreId`, `dependeDeId`) y se detiene ante red/401/409/5xx; otros 4xx descartan el cambio; un `PUT` con 404 vuelve a crear el elemento. `Espacio` lo intenta cada 10 s, al hacer otro cambio con red y desde el indicador de la barra superior o la paleta («Sincronizar cambios sin conexión»).
- **Sesión:** si al arrancar el refresh no llega al servidor, entra con el último usuario guardado; el token se renueva en la primera petición con red.
- Archivo: `<datos del SO>/cosmoflow/offline.json` (permisos 0600). Cerrar sesión borra las lecturas pero conserva la cola de ese usuario; entrar con otro usuario la descarta.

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
