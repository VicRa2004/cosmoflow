# Reglas de Mobile — Flutter (Cosmoflow)

> Parte del monorepo Cosmoflow. Para reglas generales del monorepo y convenciones de idioma ver `../AGENTS.md`.

## Operación en el Monorepo

- **Aislamiento:** La carpeta `mobile/` es un proyecto Flutter independiente (`pubspec.yaml`). No forma parte de `pnpm-workspace.yaml` y está excluida de Docker en `../.dockerignore`.
- **Dependencias de Dart/Flutter:** Se gestionan dentro de `mobile/` con `flutter pub add <paquete>`.
- **Análisis estático y formato:**
  ```bash
  pnpm lint:mobile               # desde la raíz (o `cd mobile && dart analyze`)
  cd mobile && dart format .
  ```
- **Tests:**
  ```bash
  pnpm test:mobile               # desde la raíz (o `cd mobile && flutter test`)
  ```
- **Ejecución en desarrollo:**
  ```bash
  cd mobile && flutter run
  ```
  - En simulador de iOS, el backend local responde en `http://localhost:3000`.
  - En emulador de Android, el `localhost` del host responde en `http://10.0.2.2:3000`.

---

## Arquitectura y Organización de Archivos (`lib/`)

Espejo de la arquitectura modular de `frontend/src/`, separando la infraestructura compartida (`core/`) de los módulos de dominio (`modules/`):

```text
mobile/lib/
├── core/                           # Base transversal y compartida
│   ├── api/                        # Cliente HTTP (Dio), interceptor JWT + cookie refresh_token y modelos OpenAPI
│   ├── auth/                       # Estado de sesión, almacenamiento seguro (Keychain/Keystore) y permisos efectivos
│   ├── config/                     # Configuración de entorno y URL base de la API
│   ├── layout/                     # Shell principal, barra de navegación y cabecera
│   ├── notificaciones/             # Notificaciones locales y servicio de recordatorios programados
│   ├── offline/                    # Modo sin conexión completo en SQLite: AlmacenLocal/SqfliteAlmacenLocal, NotasLocalStore, TareasLocalStore, ColaSinConexion, OperacionPendiente, ConectividadService, SincronizadorOffline y AvisoPendientes
│   ├── push/                       # Integración con Firebase Cloud Messaging (FCM)
│   ├── router/                     # Configuración de GoRouter y guardián de rutas autenticadas
│   ├── tiempo_real/                # EventosEnVivo: una conexión SSE a `/api/eventos`; las pantallas escuchan `EventosEnVivo.cambios[recurso]` y recargan en silencio; `Turnos` evita que una respuesta vieja pise a una nueva
│   ├── theme/                      # Sistema de diseño «Noche índigo» (ThemeData claro/oscuro, tokens de color y tipografía)
│   └── widgets/                    # EstadoCargando/Error/Vacio, confirmar(), ejecutarConAviso(), PaginaEditor, CampoFecha, BarraFiltros + FiltroDesplegable (filtros tipo `<Select>` de la web, no chips en fila), EditorMarkdown (Crepe de la web en WebView: `assets/editor/`, se regenera con `pnpm build:editor-movil` desde la raíz)
│
├── modules/                        # Lógica de dominio modular (en español)
│   ├── auth/                       # Login, Registro, Google OAuth, 2FA y Recuperar contraseña
│   ├── busqueda/                   # Búsqueda global de tareas, notas, proyectos y equipos
│   ├── dashboard/                  # Portada Pendientes (pestañas Por hacer, Por revisar, Esperando revisión y Todas)
│   ├── notas/                      # Notas personales y de proyecto: vistas Carpetas (cuadrícula + migas) y Lista (árbol), mover arrastrando (mantener pulsado), editor Crepe
│   ├── notificaciones/             # Bandeja de notificaciones in-app
│   ├── metricas/                   # Métricas de organización (pestaña) y propias (`/metricas`): modelo, gráficos y `VistaMetricas`
│   ├── organizaciones/             # Organizaciones, equipos, proyectos, miembros, invitaciones, roles, resumen (fijados y actividad) y ajustes
│   ├── papelera/                   # Tareas, notas y recordatorios borrados (restaurar o eliminar definitivamente)
│   ├── perfil/                     # Perfil de usuario, seguridad y preferencias
│   ├── plantillas/                 # Plantillas de tareas personales y de organización
│   ├── recordatorios/              # Recordatorios independientes (`/recordatorios`, desde Perfil): personales o de organización, repetición, pausar/activar; los borrados van a la Papelera
│   ├── tags/                       # Etiquetas personales y de organización
│   └── tareas/                     # Tareas personales y compartidas (subtareas, dependencias, comentarios, adjuntos, responsables y tags)
│
└── main.dart                       # Punto de entrada de la aplicación
```

---

## Reglas de Desarrollo en Mobile

### 1. Autenticación
- El backend entrega `accessToken` en el body JSON (15 min) y `refresh_token` en una cookie `HttpOnly` (`Path=/api/auth`, 30 días).
- El interceptor HTTP (`core/api/`) captura el header `set-cookie` en `/api/auth/login`, `/api/auth/registro` y `/api/auth/refresh`, extrae `refresh_token` y lo persiste de forma segura en `FlutterSecureStorage`.
- Ante un `401`, el interceptor serializa la renovación (una sola petición `/api/auth/refresh` en vuelo enviando `Cookie: refresh_token=...`) y reintenta las peticiones encoladas. Si `/api/auth/refresh` devuelve `401`, limpia la sesión y redirige a `/login`.

### 2. Idioma del Código y Diseño Preventivo
- Seguir la regla de idioma del monorepo (`../AGENTS.md`): **español** para dominio y negocio (`Usuario`, `Tarea`, `Nota`, `obtenerTodos`, `crear`), **inglés** para sufijos técnicos y términos estándar (`Repository`, `Controller`, `State`, `Widget`, `email`, `password`, `token`).
- Mantener los archivos por debajo de **250-300 líneas**, extrayendo widgets de presentación y repositorios/servicios de datos.

### 3. Diseño: identidad web, ergonomía nativa
- **Identidad** de `../frontend/DESIGN.md` («Noche índigo»): un solo acento índigo (acción primaria, foco, selección), bordes de 1px en lugar de sombras, tokens `context.colores` (nunca hex ni `Colors.*` en widgets), claro/oscuro/sistema.
- **Ergonomía** de app nativa, no de escritorio: márgenes 16 dp, áreas táctiles ≥ 48 dp, un solo título por pantalla (en la `AppBar`), acción primaria en FAB, listas como filas, 3–4 destinos en la `NavigationBar`, cada acción en un solo sitio. Detalle completo en la skill **`disenar-pantallas-mobile`**.

### 4. Formularios y modales
- **Pantalla completa con ruta propia** para crear/editar entidades o cualquier campo multilínea (`/<recurso>/nueva`, `/<recurso>/:id/editar`).
- **Diálogo** solo para confirmaciones; **bottom sheet** para acciones rápidas de 1–2 campos.
- El form va en `widgets/<entidad>_form.dart`, separado de la página; si pasa de ~200 líneas se divide por secciones. Toda eliminación pide confirmación.
- Detalle completo en la skill **`disenar-formularios-mobile`**.

### 5. Sin conexión (completo con SQLite)
- **Persistencia local (`AlmacenLocal` / `SqfliteAlmacenLocal`):** base SQLite (`cosmoflow_offline.db`, `sqflite`) particionada por `usuario_id` con tablas `notas`, `carpetas`, `tareas`, `tags`, `operaciones` y `meta` (`seq_local` genera IDs temporales negativos `-1, -2, ...` para registros creados sin red).
- **Lectura y mutaciones personales offline (`NotasLocalStore`, `TareasLocalStore`):** las notas, carpetas y tareas **personales** (más la lectura de tags personales) se pueden listar, buscar, filtrar, crear, editar, duplicar y eliminar sin conexión. `TareasLocalStore` replica el orden RN-43 y `NotasLocalStore` sube notas/subcarpetas al padre al borrar una carpeta. Los elementos compartidos (organizaciones, equipos y proyectos) requieren red.
- **Cola persistente con compactación (`ColaSinConexion`, `OperacionPendiente`):** persiste las mutaciones en la tabla `operaciones` (y migra una sola vez la cola legada de `SharedPreferences` si existe). Compacta operaciones sobre el mismo registro (`crear + actualizar` → `crear`, `crear + eliminar` → elimina ambas, `actualizar + actualizar` → fusiona, `actualizar + eliminar` → `eliminar`). Cada operación lleva su `Idempotency-Key` para evitar duplicados en reintentos, y durante el envío remapea IDs temporales negativos (`carpetaId`, `padreId`, `dependeDeId`) a los IDs reales del servidor.
- **Conectividad y sincronización Push → Pull (`ConectividadService`, `SincronizadorOffline`):** `ConectividadService` escucha cambios de red vía `connectivity_plus` para evitar timeouts innecesarios y disparar sincronización al reconectar. `SincronizadorOffline` ejecuta el ciclo serializado (una sola ejecución en vuelo para respetar la rotación del refresh token) al restaurar sesión, al iniciar sesión, al volver a primer plano, al recuperar la red y cada 30 s desde `main.dart`:
  1. **Push FIFO:** vacía `ColaSinConexion` en orden. Se detiene ante error de red, `401`, `409` o `5xx`; ante un `404` en `PUT` de nota o tarea, la recrea desde el estado local; otros `4xx` descartan la operación.
  2. **Pull paginado:** descarga el snapshot personal de notas, carpetas, tareas y tags desde el servidor reemplazando el caché local sin pisar los IDs que aún tienen operaciones pendientes.
  3. **Recordatorios:** reprograma notificaciones locales si hubo cambios o si se forzó el refresco.
- **Sesión sin conexión y avisos:** si al abrir la app el refresh no alcanza al servidor (sin ser `401`), `restaurarSesion` entra en modo sin conexión con el último usuario guardado (`SesionStore.sinConexion`, sin `accessToken`). Al cerrar sesión se limpia el caché del usuario en SQLite y en memoria. `AvisoPendientes` / `avisoPendientes` muestra el banner de estado (sin conexión, sincronizando o cambios pendientes con acción «Reintentar») y `avisarSiEncolada` notifica cuando un alta queda guardada en local.

## Skills

En `mobile/.agents/skills/` (enlazadas en `.claude/skills/` con `link-skills` desde la raíz). Propias del proyecto, obligatorias al tocar UI:

- `disenar-pantallas-mobile` — anatomía de pantalla, navegación, listas, estados, medidas.
- `disenar-formularios-mobile` — página vs. bottom sheet vs. diálogo, estructura del form.

Las demás (`flutter-*`, `dart-*`) son genéricas de `flutter/agent-plugins` y otros; ver `../skills-lock.json`.
