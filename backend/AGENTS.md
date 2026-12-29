# Reglas del Backend (Cosmoflow)

> Parte del monorepo Cosmoflow. Para reglas de workspaces, instalación y lint ver `../AGENTS.md`.

## Operación en el monorepo

- **Instalar:** siempre con pnpm desde la raíz y versión exacta: `pnpm add -E <paquete> --filter backend`. Prohibido `bun install` / `bun add`.
- **Ejecutar:** siempre con Bun desde este workspace: `pnpm --filter backend dev`, `pnpm --filter backend test`, `bun scripts/create-admin.ts`, `bun prisma/seed.ts`.
- **Lint:** no hay Biome local; se lintea desde la raíz con `pnpm lint` / `pnpm lint:fix`.
- Todas las rutas de este archivo son relativas a `backend/` (`src/`, `prisma/`, `scripts/`).

## Stack

- **Runtime:** Bun (solo ejecución, nunca instalación)
- **Framework:** Hono
- **DB:** Solo Prisma v7 con PostgreSQL (pinnado a `7.x`, prohibido v8)
- **Idioma de respuesta:** Español

## Skills

Viven en `backend/.agents/skills/`: arquitectura hexagonal, Prisma (solo PostgreSQL), `crear-modulo`, `testing-backend` y `autenticacion`. Las transversales (`code-design-and-structure`, `optimal-test-design`, `typescript-advanced-types`) están en la raíz.

## Dependencias

Antes de instalar cualquier paquete, revisar `package.json` para confirmar si ya existe.

## Arquitectura

- `src/` — todo el código
- `src/core/` — base general, utilidades compartidas, configuración y módulos de dominio transversales (ej. `src/core/usuario`)
- `src/modules/<nombre>/{domain,application,infrastructure}` — módulos de características delimitadas (ej. `auth`, `autorizacion`)

## Capas

### Domain

Interfaces, errores (extendiendo `BaseError`) y modelos. Sin dependencias de frameworks.

### Application

- Método principal de Use Cases: `ejecutar` (nunca `run` ni `execute`). Idioma de los nombres: ver "Idioma del código" en `../AGENTS.md`
- Prohibido devolver entidades de dominio hacia HTTP. Usar Mappers y DTOs
- DTO solo si tiene forma (varios campos: entrada de crear/actualizar, filtros de listado, salida). Un único primitivo va como parámetro: `ejecutar(id: number)`, no `ejecutar({ id })`

### Infrastructure — HTTP

Todo en `infrastructure/http/`: Rutas, Controladores, Middlewares, Schemas.

**Middlewares** — llamar `await next()` fuera de cualquier `try/catch` propio, para no capturar errores de los handlers siguientes. Para códigos HTTP usar `ContentfulStatusCode` (`hono/utils/http-status`), nunca `as any`.

**Controladores** — en `http/controllers/`, por defecto **uno por recurso** (`UsuarioController` con `crear`, `obtenerTodos`, `obtenerUno`, `actualizar`, `eliminar`). Separar en varios cuando pase de ~6 handlers, cuando los handlers necesiten dependencias muy distintas o cuando tengan un ciclo HTTP propio (p. ej. `auth`: 4 controladores por las cookies del refresh token):

- Heredan de `BaseController`, usan `this.executeSafely(c, async () => { ... })`
- Cada handler es un método flecha `nombre = (c: Context): Promise<Response> => ...` (Hono usa `Context`, nunca `req, res`). Un controlador de un solo handler lo llama `ejecutar`
- Reciben sus casos de uso en un objeto con nombres (`{ crear, obtenerUno, ... }`), no posicionales

**Rutas** — clases en `http/routes/`:

- Reciben controladores y middlewares por constructor
- `public readonly router = new OpenAPIHono()` interno (`@hono/zod-openapi`; nunca `Router()` de Express)
- Documentación: antes de cada endpoint, `this.router.openAPIRegistry.registerPath({...})` con los mismos schemas Zod que valida el controlador (helpers en `core/shared/infrastructure/http/openapi.ts`). Nada de JSDoc `@openapi`
- Registro de endpoints: `this.router.get("/", this.controller.obtenerTodos)` o `this.router.post("/", middleware.handle(...), this.controller.crear)`
- Prohibido usar `container.get()` en la declaración de rutas
- Montaje en el servidor: en el `mount` del `module.ts` del módulo con `app.route("/api/...", new Router(...).router)`

## Inyección de dependencias

Sin decoradores ni librería de DI (ADR [0006](../docs/decisions/0006-contenedor-propio.md)).

- **`module.ts` = composition root del módulo:** construye repos, casos de uso, controladores y router con `new` y pasa las dependencias por constructor. Fuera de `module.ts` (y de los tests) no se cablea nada.
- **Contenedor (`DependencyContainer`, `src/core/shared/infrastructure/di/`):** solo para lo que se comparte entre módulos o se puede sustituir. Tokens tipados con `token<T>("Nombre")`; `container.set(TOKEN, () => new Impl())` en `register` y `container.get(TOKEN)` en `mount`/`onStart` (tipado, sin casts). Todo es singleton y se resuelve en diferido; registrar de nuevo un token lo sustituye.
- **Tokens:** los compartidos del núcleo en `TOKENS` (`src/core/shared/infrastructure/di/tokens.ts`: `EventBus`, `PermisoGuard`, `Mailer`, `Scheduler`, `UnitOfWork`, `Almacenamiento`); los de cada módulo en su `infrastructure/tokens.ts` (`USUARIO_TOKENS`, `AUTH_TOKENS`), exportados por `index.ts`. Lo interno de un módulo no lleva token.
- `container.ts` solo registra la infraestructura compartida (`EventBus`, guard por defecto, `Mailer`: SMTP si hay `SMTP_HOST`, si no Resend si hay `RESEND_API_KEY`, si no consola; `Scheduler`, `UnitOfWork`; `Almacenamiento`: S3 si hay `S3_BUCKET`, si no disco) y luego recorre `src/modules.ts`.

## Miembros internos y clientes

`miembro_organizacion` incluye a los clientes de soporte, que para lo interno son ajenos (ADR [0009](../docs/decisions/0009-clientes-de-soporte.md)): toda consulta de pertenencia (`miembroOrganizacion.*`, `organizacion.miembros`) filtra `tipo: "interno"`.

## Piezas de infraestructura del núcleo

Puertos en `core/shared/domain/`, implementaciones en `core/shared/infrastructure/`.

- **Transacciones (`TOKENS.UnitOfWork`):** `uow.ejecutar(async () => { ... })` hace atómico todo lo que ocurre dentro. Los repositorios no cambian: el `prisma` exportado por `core/config/prisma.ts` es un proxy que usa la transacción en curso (AsyncLocalStorage). Las transacciones anidadas y los `prisma.$transaction` internos se unen a la exterior. Patrón en los casos de uso de escritura: guardar + `eventBus.publishAll(...)` dentro del mismo `uow.ejecutar` (con `eventos-outbox` el evento se guarda en la misma transacción).
- **Tareas programadas (`TOKENS.Scheduler`):** `scheduler.programar("modulo.tarea", cadaMs, async () => ...)` en el `onStart` del módulo. No solapa ejecuciones, loguea los errores y se detiene en el apagado. Nunca `setInterval` suelto.
- **Archivos (`TOKENS.Almacenamiento`):** `guardar(clave, bytes, tipo)`, `obtener(clave)`, `eliminar(clave)`. Local en `STORAGE_DIR` (por defecto `uploads/`, volumen `uploads` en Docker) o S3/R2/MinIO con el cliente nativo de Bun. Validar el tipo por los bytes (magic bytes), no por el `Content-Type`. Ejemplo: avatar del usuario (`/api/avatares`, `CambiarAvatarUseCase`).
- **Contexto de petición (`core/shared/infrastructure/contexto.ts`):** `contexto.actual()` da `requestId` y `usuarioId` en cualquier punto de la petición sin pasarlos por parámetro. Logs con `log.info|warn|error` de `core/shared/infrastructure/logger.ts` (en prod JSON con `requestId`/`usuarioId`). Los buses copian el contexto en `event.meta` al publicar.
- **Altas idempotentes (`core/shared/infrastructure/http/idempotencia.ts`):** middleware para un `POST` de alta, detrás de `authMiddleware`. Con la cabecera `Idempotency-Key` guarda la respuesta 2xx en `clave_idempotencia` (por usuario, 7 días) y el reintento la recibe sin crear otra fila; mientras la original sigue en curso responde 409. Lo usan `POST /api/tareas` y `POST /api/notas` (cola sin conexión de la app móvil).
- **Borrado lógico:** `usuario.deleted_at`. `PrismaUsuarioRepository.eliminar` lo rellena y todas sus búsquedas filtran `deletedAt: null`; un usuario borrado no puede hacer login. El email sigue ocupado (índice único): para reutilizarlo, borrar la fila a mano. La baja voluntaria (`DELETE /api/cuenta`, módulo `auth`) sí anonimiza la fila y libera el email; borra lo personal en `PrismaDatosCuentaRepository`, así que **una tabla nueva con datos personales del usuario debe añadirse allí** (y a la exportación, `GET /api/cuenta/exportacion`, si es contenido suyo). Quién hizo qué no va en columnas `creadoPor`/`actualizadoPor`: lo guarda el módulo `auditoria`.

## Verificación de arquitectura y código sin uso

- **Dependency-Cruiser (`pnpm check:architecture`, config en `.dependency-cruiser.cjs`):** valida el grafo de imports de `src/`:
  1. **Domain → Infrastructure ❌** y **Domain → Application ❌**.
  2. **Application → Infrastructure ❌**.
  3. **Dependencias circulares ❌**.
  4. **Módulo A → internals de Módulo B ❌:** entre módulos (`src/modules/*`, `src/core/*`) sólo se importa vía `index.ts` público o desde `src/core/shared/` y `src/core/config/`.
  5. **`domain/` y `application/` sin librerías de infraestructura:** prohibido Node I/O (`fs`, `node:http`, `net`, …; se permiten `node:crypto` y `node:util`), Hono, Prisma/cliente generado, librerías HTTP y drivers de BD (`pg`).
  - Los `*.spec.ts` / `*.test.ts` están exentos de las reglas de capas.
- **Knip (`pnpm knip`, desde la raíz):** detecta archivos, exports y dependencias sin uso, y dependencias no listadas en `package.json`.
- Ejecutar ambos al añadir, mover o eliminar archivos, exports, dependencias o imports entre capas/módulos.

## Módulos enchufables

Cada módulo tiene un `module.ts` que exporta un `AppModule` (`src/core/shared/infrastructure/di/AppModule.ts`): `register?(container)`, `mount?(app, container)` y `onStart?(container)` (tareas de arranque, p. ej. la limpieza de refresh tokens de `auth`). La lista de módulos activos es `src/modules.ts`, el **único archivo central** que se toca al añadir o quitar uno. El `module.ts` no se exporta por `index.ts` (crearía ciclos entre módulos); solo lo importa `src/modules.ts`.

- **Núcleo (siempre presentes):** `core/usuario`, `modules/auth`.
- **Opcionales:** `modules/autorizacion`, `modules/eventos` o `modules/eventos-outbox` (uno de los dos), `modules/auditoria`.
- **`autorizacion` expone:** `/api/permisos` (CRUD + permisos efectivos; `GET /api/permisos/mios` da los del usuario autenticado sin permiso extra, para que la interfaz oculte lo que no puede usar), `/api/roles` (CRUD de roles con sus permisos; no se borra un rol con usuarios) y `/api/asignaciones/usuarios/{id}` (roles y permisos directos del usuario, reemplazo completo). Permisos: `roles:*` y `asignaciones:leer|actualizar`. Los roles cambian en el JWT al renovar el token; los permisos se consultan en BD en cada petición.
- **Permisos sin `autorizacion`:** las rutas usan el contrato `PermisoGuard` (`TOKENS.PermisoGuard`, en `core/shared/infrastructure/http/permisoGuard.ts`). El núcleo registra `PermitirAutenticadoGuard` (solo exige estar autenticado) y `autorizacion` lo sustituye por `RequierePermisoMiddleware` al registrarse. Sin `autorizacion`, **cualquier usuario autenticado** pasa los `requierePermiso`.
- **Eventos sin `eventos`:** los casos de uso publican en `TOKENS.EventBus` y los módulos se suscriben en su `mount` (no en `register`: el bus real puede registrarse después). El núcleo registra `NoopEventBus` (no entrega nada) y `eventos` lo sustituye por `InMemoryEventBus`. Quitar `eventos` = borrar su carpeta y su línea en `src/modules.ts`; no hay schema ni casos de uso que tocar. Añadirlo = lo inverso. Un subscriber de `"*"` recibe todos los eventos.
- **`eventos-outbox` (alternativa a `eventos`):** `publish` inserta en `evento_outbox` dentro de la transacción en curso y una tarea del `Scheduler` los entrega cada 2 s con el `contexto` original (entrega «al menos una vez»: subscribers idempotentes; 10 intentos y se queda en la tabla con `ultimoError`; los procesados se purgan a los 7 días). Activarlo = cambiar `eventosModule` por `eventosOutboxModule` en `src/modules.ts`. Quitarlo: carpeta, modelo `EventoOutbox` y migración.
- **`auditoria`:** suscrito a `"*"`, guarda cada evento con su `meta` (usuario y request id) en la tabla `auditoria` y expone `GET /api/auditoria` (paginado, filtros `evento` y `usuarioId`, permiso `auditoria:leer`). Necesita `eventos` o `eventos-outbox`; con el bus en memoria la auditoría se pierde si el proceso cae. Quitarlo: carpeta, línea en `src/modules.ts`, modelo `Auditoria` + migración y el permiso del seed.
- **`mcp` (conector para Claude):** servidor MCP en `/mcp` (SDK v2, `createMcpHandler`: spec 2026-07-28 sin estado y, para clientes que aún hacen `initialize`, 2025-11-25 sin sesión; cada herramienta llama a la API REST con el token de la petición, así que aplican los mismos permisos y validaciones) y OAuth 2.1 con PKCE y registro dinámico en `/.well-known/*` y `/api/oauth/*`, porque claude.ai no admite un token fijo. La pantalla de permiso es `/autorizar-conexion` en el frontend. El token que recibe el cliente es un token personal de `auth` con `clientId`: aparece en el perfil y se revoca igual, caduca a la hora y se renueva con un refresh token que rota en cada uso (`grant_type=refresh_token`); las conexiones sin uso en 90 días se revocan solas (tarea `auth.limpiar-tokens`). Los destinos permitidos están en `domain/destinoConexion.ts`. Cualquier token personal (también una conexión) puede limitarse con alcances por área (`tareas|notas|recordatorios|notificaciones|organizaciones|releases|tickets` × `leer|escribir`, más `busqueda:leer` y `metricas:leer`; escribir incluye leer; `null` = todo) desde el perfil (`PUT /api/tokens-personales/{id}/alcances`, solo con sesión); `authMiddleware` los comprueba por ruta y método con `auth/domain/alcances.ts`, y una ruta `/api` nueva fuera de esas áreas queda denegada para tokens limitados hasta añadirla allí. Herramienta, prompt o recurso (`cosmoflow://tarea/{id}`, `cosmoflow://nota/{id}`) nuevo: añadirlo en `infrastructure/herramientas/` (registrado desde `infrastructure/herramientas.ts` con sus requisitos de alcances y `soloInterno` si aplica) y a `McpRouter.e2e.spec.ts`; las tools devuelven además `structuredContent` cuando la API responde un objeto. Vistas de MCP Apps (`mostrar_pendientes` de 10 en 10, `mostrar_tarea` y `mostrar_nota`, que añaden `detalles`: lugar, responsables, tags y enlace a la web): HTML autocontenido en `infrastructure/vistas.ts` con la paleta de `frontend/src/index.css` (si cambia, copiarla), servido como `ui://cosmoflow/*` y que solo llama a tools existentes vía el host; todo dato se pinta con `textContent`. Skills (extensión `io.modelcontextprotocol/skills`, SEP-2640): cada `infrastructure/skills/<nombre>/SKILL.md` se sirve como `skill://cosmoflow/<nombre>/SKILL.md` (`skills.ts`, cargadas al arrancar en modo estricto: una skill mal formada tumba el arranque); los prompts se mantienen para clientes sin la extensión. Las instrucciones del servidor están en `infrastructure/instrucciones.ts` (con añadidos por `clientInfo.name`). El `traceparent` del cliente (`_meta` o cabecera) se reenvía a la API, y `server.ts` guarda su trace-id en `contexto` para etiquetar los errores en GlitchTip. Las guías de conexión (Claude, Claude Code, ChatGPT, OpenCode y Antigravity) están en el perfil (`ConectarClaudeCard`). El `client_id` puede ser una URL (CIMD) o salir del registro dinámico. `APP_URL` debe ser el dominio público exacto: los metadatos de OAuth salen de ahí.
- **`busqueda`:** búsqueda global `GET /api/busqueda?q=` (2–100 caracteres; hasta 5 tareas, notas, proyectos y equipos) con los permisos `tareas:leer`, `notas:leer` y `organizaciones:leer`. Lee las tablas directamente con la misma visibilidad que cada listado (las tareas reutilizan `tareaVisiblePara` de `modules/tarea`): si cambia una regla de visibilidad, cambiarla también en `PrismaBusquedaRepository` (lo vigila su e2e). `contains` insensible a mayúsculas es ILIKE y lo sirven los índices GIN de `pg_trgm` (migración `busqueda_global`). Los tokens limitados requieren `busqueda:leer`.
- **`tiempo-real`:** `GET /api/eventos` es un stream SSE por usuario (latido cada 25 s; anula el `idleTimeout` de Bun para esa petición). `DifundirCambiosTareas` escucha los eventos `tarea.*` y manda `event: cambio` con `{ recurso: "tareas" }` al dueño y responsables (personal) o a los miembros de la organización (compartida); el aviso no lleva datos, el cliente vuelve a pedir con sus permisos. La web lo escucha en `useTareasEnVivo` (invalida `tareasKeys.all`). Un recurso nuevo = otro subscriber y otro valor de `recurso`. Las conexiones viven en memoria: con varias réplicas ver `docs/escalado.md`. No está en las áreas de alcances.
- **`ticket` (soporte, #424):** `/api/organizaciones/{id}/tickets`. El guard global solo pide permisos que tiene cualquiera: quién es equipo (`tickets:ver`/`tickets:gestionar`) o cliente, y qué puede, lo decide `AccesoTickets`, la única barrera. Al cliente se le limita a sus tickets (generales o de proyectos a los que accede) y los DTO son lista blanca (`application/mappers.ts`): un campo nuevo no le llega salvo que se ponga antes del `if`. Reglas y plazos en `domain/Ticket.ts`; el cierre automático es la tarea `ticket.cerrar-resueltos`. Las categorías (`…/categorias-ticket`, `tickets:configurar`) se borran en lógico y las elige quien abre el ticket; `GET /api/tickets/accesos` da al cliente sus organizaciones, proyectos y categorías (solo id y nombre). Dar acceso a un cliente basta: no hay activación por proyecto. Los archivos los guarda `adjunto` (`ADJUNTO_TOKENS.ArchivosTicket`, columnas `adj_fkticket*`): no se sirven por `/api/adjuntos` ni los toca la limpieza de huérfanos.
- **`preferencia`:** preferencias de interfaz por usuario (markdown, tamaño, «Nueva» en Pendientes) en `GET/PUT /api/preferencias`, sin permiso propio. Se guardan como JSON en `preferencia_interfaz`: una opción nueva va en `domain/PreferenciasInterfaz.ts` (con su valor por defecto) y en `preferenciaSchemas.ts`, sin migración. `proyectosFijados` se guarda entero pero solo se devuelven los proyectos visibles (máximo 5 por organización); los ocultos se conservan al reescribir (`combinarFijados`). La visibilidad replica la del listado de proyectos.

### Cómo quitar un módulo

Ejemplo con `autorizacion` (probado: `pnpm verify` pasa tras estos pasos):

1. **Carpeta:** borrar `src/modules/<nombre>/`.
2. **Lista:** quitar su línea (import y entrada) en `src/modules.ts`.
3. **Schema:** borrar sus modelos y las relaciones inversas en otros modelos de `prisma/schema.prisma`. Para `autorizacion`: `Permiso`, `RolPermiso`, `UsuarioPermiso`, `Usuario.permisosDirectos` y `Rol.permisos` (`Rol` y `UsuarioRol` son del núcleo: los roles van en el usuario y en el JWT).
4. **Migración:** `pnpm db:migrate` (crea una migración nueva que elimina las tablas) y `pnpm db:generate`.
5. **Seed / scripts:** quitar lo que use esos modelos en `prisma/seed.ts` y `scripts/` (para `autorizacion`: secciones 2 y 3 del seed, permisos y su asignación a roles).
6. **Frontend:** quitar sus rutas en `frontend/src/routes/`, sus enlaces en `frontend/src/core/components/layout/navegacion.ts` y su carpeta en `frontend/src/modules/` (ver `frontend/AGENTS.md`). Para `autorizacion`: `modules/roles/`, `routes/_authenticated/roles.tsx`, el enlace «Roles» y el botón «Permisos» de `UsuariosTable` con su `AsignacionUsuarioPanel` en `UsuariosPage`.
7. **Contrato API:** `pnpm gen:api` y commitear `schema.gen.ts`.
8. **Cierre:** `pnpm verify`.

Añadir un módulo es lo inverso: `pnpm gen:module <nombre>` crea la carpeta, su modelo Prisma y su línea en `src/modules.ts` (skill `crear-modulo`).
