# 06 — Claves cortas de proyecto e integración Git (GitHub / GitLab)

- **Pilar:** DX + Gestión de proyectos de software
- **Ola sugerida:** 2 (Diferenciadores clave)
- **Impacto / Esfuerzo:** Muy alto / Medio-Alto
- **Dependencias:** [02 — Concurrencia, errores y API](02-concurrencia-errores-y-api.md) (códigos de error e idempotencia). Se potencia enormemente junto con [07 — CLI y contexto de repo](07-cli-y-contexto-repositorio.md).
- **Tareas en Cosmoflow:** `#561`.

## Objetivo y por qué importa

Hoy las tareas de Cosmoflow solo tienen un ID numérico global (`#42`). En un equipo de desarrollo de software, las tareas necesitan vivir junto al código:

- Poder nombrar ramas (`feat/COSMO-142-webhooks`), commits (`Fixes COSMO-142`) y Pull Requests con un identificador corto y estable por proyecto.
- Evitar actualizar estados a mano cuando se abre un PR, falla el CI o se hace merge.
- Ver de un vistazo en la ficha de la tarea qué PRs y checks de CI están asociados.

Es probablemente el mayor multiplicador de DX para cualquier equipo que use Cosmoflow para desarrollar software.

## Estado actual en Cosmoflow

- `Proyecto` (`backend/prisma/schema.prisma`) no tiene clave corta ni contador correlativo de tareas, ni relación con repositorios Git.
- `Organizacion` **ya aplica el patrón exacto** para `Ticket`: campo `ultimoTicket Int @default(0)` reservado de forma atómica con `UPDATE ... RETURNING` dentro de la transacción de alta para garantizar correlativos únicos sin colisiones (`Ticket.numero`).
- `Tarea` solo tiene `id` autoincremental global. No hay tablas de repositorios ni de enlaces a ramas, commits o PRs.
- No existe endpoint de webhooks entrantes de GitHub ni de GitLab.

## Propuesta de mejora

### 1. Clave corta de proyecto y código legible de tarea (`COSMO-142`)

- **Esquema Prisma:**
  - En `Proyecto`: `clave String? @db.VarChar(12)` (única por `organizacionId` entre proyectos vivos, mayúsculas `A-Z0-9`) y `ultimaTarea Int @default(0)`.
  - En `Tarea`: `numero Int?` (único por `[proyectoId, numero]` cuando no es null).
  - Reutilizar el patrón atómico `UPDATE proyecto SET pry_ultima_tarea = pry_ultima_tarea + 1 WHERE pry_id = ... RETURNING pry_ultima_tarea` al crear o mover una tarea hacia un proyecto con `clave`.
  - Mantener `id` numérico como clave interna y añadir resolución por código (`COSMO-142`) en API (`GET /api/tareas/COSMO-142` o `/api/proyectos/{clave}/tareas/{numero}`), búsqueda global, paleta `Ctrl+K` y herramientas MCP.
  - Backfill opcional para proyectos existentes mediante script o al asignar la `clave` por primera vez.

### 2. Vínculo Proyecto ↔ Repositorios

- Modelo `RepositorioProyecto`: `id`, `organizacionId`, `proyectoId`, `proveedor` (`github` | `gitlab`), `nombreCompleto` (ej. `VicRa2004/cosmoflow`), `url`, `secretoWebhookCifrado` (AES-256-GCM), `ramaBase` (`main`), `autoTransiciones` (JSON configurable), `isActivo`.
- Permitir **uno o varios repositorios por proyecto** (soporta tanto monorepos como proyectos multi-repo).

### 3. Webhook entrante de GitHub / GitLab

- Endpoint público `/api/integraciones/git/{proveedor}/{repositorioId}` (o unificado por organización) con:
  - Validación estricta de firma (`X-Hub-Signature-256` HMAC-SHA256 en GitHub; `X-Gitlab-Token` en GitLab).
  - Idempotencia por id de entrega (`X-GitHub-Delivery` / `X-Gitlab-Event-UUID`).
  - Detección de referencias de tareas en nombres de rama, títulos/cuerpos de PR y mensajes de commit mediante regex (`\b[A-Z][A-Z0-9]{1,11}-\d+\b`), validando que la clave corresponda a un proyecto vinculado a ese repositorio.
- **Modelo `VinculoGitTarea`:**
  - `id`, `tareaId`, `repositorioId`, `tipo` (`rama` | `commit` | `pr`), `identificadorExterno` (SHA, número de PR o nombre de rama), `titulo`, `url`, `estado` (`abierto` | `borrador` | `fusionado` | `cerrado`), `estadoCi` (`pendiente` | `exito` | `fallo`), `autor`, `actualizadoEn`.
- **Transiciones automáticas configurables** (por repositorio/proyecto):
  - Rama creada / primer commit referenciando `COSMO-142` → `pendiente` pasa a `en_progreso`.
  - PR abierto (no draft) → pasa a `en_revision` (respetando `revisorId` si existe).
  - PR con palabra clave de cierre (`Fixes COSMO-142`, `Closes COSMO-142`) fusionado en `ramaBase` → pasa a `completada` (o a `en_revision` si la organización/proyecto exige validación humana final).
  - Guardar cada evento en la actividad de la tarea y emitir SSE (`tiempo-real`) para refrescar la UI al instante.

### 4. Ergonomía en Web, Desktop, Mobile y MCP

- Mostrar la clave `COSMO-142` en listados, tableros Kanban, calendario, línea de tiempo y paleta `Ctrl+K`.
- Sección **"Código / Pull Requests"** en la ficha de la tarea con enlace directo al PR/commit y badge del estado de CI (`verde` / `rojo` / `pendiente`).
- Acción rápida **"Copiar nombre de rama"** (p. ej. `feat/COSMO-142-slug-del-titulo`, con selector de prefijo `feat/`, `fix/`, `chore/`) en web, `desktop/` y helper en MCP (`obtener_tarea` / `contexto_tarea` puede devolver `ramaSugerida`).
- También permitir que los agentes/CI consulten los vínculos Git de una tarea vía MCP.

## Decisiones tomadas (2026-12-27)

- **Clave de proyecto opcional:** `Proyecto.clave` será opcional (única por `organizacionId` entre proyectos vivos) y las tareas obtienen `numero` atómicamente solo en proyectos con clave.
- **Resolución con contexto de organización:** resolver `CLAVE-NUMERO` exigiendo `organizacionId` (`/api/organizaciones/{orgId}/tareas/{codigo}` o parámetro `?organizacionId=`) para evitar colisiones entre organizaciones que elijan la misma clave.
- **Proveedor inicial:** empezar solo con webhook entrante de **GitHub** (`X-Hub-Signature-256` + `X-GitHub-Delivery`), dejando la abstracción lista para GitLab después.
- **Merge respetando el dominio:** al fusionarse un PR con `Fixes`/`Closes`, **respetar dependencias (`bloqueada`) y `revisorId`** (nunca hacer bypass silencioso; si exige revisión o está bloqueada, pasar a `en_revision` o registrar el motivo en la actividad/comentario).

## Preguntas abiertas para indagar

- Si una tarea **se mueve** de un proyecto A a un proyecto B (cuando se permita mover entre proyectos) o de personal a proyecto, ¿asigna nuevo `numero` y conserva alias del código anterior para no romper links de PRs viejos?
- ¿Qué nivel de integración necesitamos a futuro: solo webhook entrante (sin OAuth App de GitHub) o también GitHub App para leer detalles extra / comentar en el PR desde Cosmoflow?

## Tareas candidatas para Cosmoflow

- [ ] Añadir `clave` y `ultimaTarea` a `Proyecto`, y `numero` a `Tarea` en `schema.prisma` (migración + índices únicos)
- [ ] Asignar `numero` atómicamente (`UPDATE ... RETURNING`) en alta/movimiento de tareas hacia proyectos con clave
- [ ] Soportar resolución de tareas por código (`CLAVE-NUMERO`) en API REST, búsqueda global y MCP
- [ ] Crear modelos Prisma `RepositorioProyecto` y `VinculoGitTarea` con UI básica de configuración en el proyecto
- [ ] Implementar endpoint de webhook entrante de GitHub (validación `X-Hub-Signature-256`, idempotencia por delivery ID, parser de claves y keywords `Fixes`/`Closes`)
- [ ] Implementar transiciones automáticas configurables (rama → `en_progreso`, PR → `en_revision`, merge → `completada`/`en_revision`) y registro en actividad/SSE
- [ ] Mostrar `COSMO-142`, sección de PRs/checks de CI y botón "Copiar nombre de rama" en web y `desktop/`
- [ ] Incluir `codigo` y `ramaSugerida` en DTOs y herramientas MCP (`obtener_tarea`, `contexto_tarea`)
- [ ] *(Posterior)* Añadir adaptador para webhooks de GitLab reutilizando el mismo caso de uso de procesamiento
