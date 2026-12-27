# 03 — Gobernanza, trazabilidad y seguridad para agentes

- **Pilar:** AX (Seguridad y Gobernanza)
- **Ola sugerida:** 1 (trazabilidad y alcances) y 2 (tokens por proyecto, revisión obligatoria y `claim`/`lease`)
- **Impacto / Esfuerzo:** Muy alto / Medio
- **Dependencias:** [02 — Concurrencia, errores y API](02-concurrencia-errores-y-api.md) (para `409 TAREA_YA_TOMADA` y `SIN_ALCANCE`).
- **Tareas en Cosmoflow:** `#560` (Ola 1: trazabilidad y alcances) y `#563` (Ola 2: tokens acotados, revisión obligatoria y `claim`/`lease`).

## Objetivo y por qué importa

Dar acceso a agentes de IA (Claude Code, OpenCode, Antigravity, CI, workers autónomos) a la herramienta donde vive la gestión real de proyectos exige **mínimo privilegio**, **trazabilidad inequívoca** y **controles *human-in-the-loop***:

- Saber con certeza qué hizo un humano vs. qué hizo un agente o pipeline de CI.
- Poder emitir un token para un agente que trabaja en el *Proyecto A* o para subir *releases* en CI sin concederle acceso al resto de la organización.
- Evitar que dos agentes en paralelo tomen la misma tarea.
- Permitir que los cambios críticos o cierres de tareas hechos por agentes pasen obligatoriamente por revisión humana.

## Estado actual en Cosmoflow

- **Sin distinción humano vs. agente en contexto/auditoría:** `AuthMiddleware` (`backend/src/modules/auth/infrastructure/http/middlewares/authMiddleware.ts`) solo añade `usuarioId` a `ContextoPeticion` (`backend/src/core/shared/infrastructure/contexto.ts`). Ni `Auditoria`, ni `ComentarioTarea`, ni `Notificacion` registran si la acción vino de una sesión web o de un `TokenPersonal` / cliente OAuth.
- **Alcances demasiado gruesos en `backend/src/modules/auth/domain/alcances.ts`:**
  - Hoy existen solo 5 áreas: `tareas`, `notas`, `recordatorios`, `notificaciones` y `organizaciones` (`leer` / `escribir`).
  - Rutas como `releases` y `tickets` caen en `/^\/api\/organizaciones(\/|$)/`, por lo que un token para subir builds o leer soporte requiere `organizaciones:escribir` o `organizaciones:leer` (con acceso excesivo a gestión de organización/miembros).
  - `/api/busqueda` y `/api/tareas/metricas` no tienen alcance propio (`/api/busqueda` queda denegado para tokens limitados).
- **Sin acotación por organización/proyecto ni caducidad en tokens manuales:** `TokenPersonal` (`backend/prisma/schema.prisma`) guarda `alcances` (JSON), `clientId` y `expiraEn`, pero los tokens manuales no caducan por defecto y no permiten restringir el acceso a un subconjunto de organizaciones o proyectos.
- **Ventaja ya existente:** `Tarea` ya tiene el estado `en_revision` y `revisorId` / `revisorIds`, lo cual es la base ideal para flujos *human-in-the-loop*.

## Propuesta de mejora

### 1. Trazabilidad "humano vs. agente" (Ola 1)

- Extender `ContextoPeticion` con metadatos opcionales de actor técnico:
  - `tokenPersonalId?: number`
  - `clienteNombre?: string` (nombre del `TokenPersonal`, `clientId` OAuth o `clientInfo.name` recibido en `McpController`).
- Propagar esos datos desde `AuthMiddleware` y `McpController` hacia:
  - `Auditoria` (en `event.meta` o columnas opcionales).
  - `ComentarioTarea` y la actividad de tareas (mostrando en UI *"Editado por Víctor vía Claude Code"* o una insignia discreta *"vía token/agente"*).
  - Logs JSON estructurados (`logger.ts`) para observabilidad y diagnóstico.

### 2. Alcances granulares por recurso (Ola 1)

- Ampliar `ALCANCES` y `AREAS` en `backend/src/modules/auth/domain/alcances.ts`:
  - `releases:leer` / `releases:escribir` (rutas `/api/organizaciones/:id/proyectos/:proyectoId/releases`).
  - `tickets:leer` / `tickets:escribir` (rutas `/api/organizaciones/:id/tickets`, respetando que `/tareas` dentro de tickets sigue exigiendo `tareas`).
  - `busqueda:leer` (ruta `/api/busqueda`).
  - `metricas:leer` (rutas `/api/tareas/metricas` y `/api/tareas/estadisticas`).
- Verificar que el orden de regex en `AREAS` evalúe las subrutas específicas antes que la genérica de `organizaciones`.
- Actualizar la pantalla de perfil (`frontend/src/modules/conexiones/` y gestión de tokens personales) para configurar los nuevos alcances con presets claros (ej. *"Solo lectura"*, *"Asistente de tareas y notas"*, *"CI de Releases"*).

### 3. Tokens acotados por organización/proyecto y caducidad (Ola 2)

- Añadir a `TokenPersonal` (o en tabla intermedia si se prefiere integridad referencial):
  - `organizacionIds` / `proyectoIds` opcionales (`null` = sin restricción adicional).
  - Selector de caducidad al crear tokens manuales (ej. 7 días, 30 días, 90 días, 1 año, o sin caducidad).
- Comprobar la restricción de organización/proyecto en un guard/helper centralizado (o desde el contexto de petición al resolver visibilidad de tareas, notas, proyectos, releases y tickets).
- Devolver error claro `403` con `codigo: "SIN_ALCANCE"` cuando el token intente tocar otro proyecto.

### 4. Política de "revisión humana obligatoria" para agentes (Ola 2)

- Añadir flag opcional en `TokenPersonal`: `exigirRevision Boolean @default(false)`.
- Cuando una petición autenticada por ese token intenta pasar una tarea a `completada` (incluso si el usuario dueño del token es también el creador o el `revisorId`), el dominio fuerza la transición a `en_revision` y notifica al revisor humano.
- Opcionalmente, considerar una configuración equivalente a nivel de `Proyecto` (*"Los agentes solo pueden dejar tareas en revisión"*).

### 5. Mecanismo atómico `claim` / `lease` para trabajo multi-agente (Ola 2)

- Pensado para múltiples agentes o desarrolladores tomando trabajo de una cola de tareas listas (`bloqueada: false`, sin responsable):
  - Campos opcionales en `Tarea` (o tabla auxiliar `ReservaTarea`): `reservadaPorId`, `reservadaTokenId`, `reservadaHasta`.
  - Endpoints:
    - `POST /api/tareas/{id}/tomar` (opcional `{ ttlMinutos }` y/o transición automática a `en_progreso`): operación atómica en transacción (`UPDATE ... WHERE` o `FOR UPDATE`) que falla con `409 TAREA_YA_TOMADA` si otro actor tiene una reserva vigente.
    - `POST /api/tareas/{id}/liberar` (libera la reserva explícitamente).
    - `POST /api/tareas/{id}/renovar` (extiende el lease en tareas largas).
  - Tarea programada en `TOKENS.Scheduler` para liberar reservas vencidas y opcionalmente dejar un evento en la actividad de la tarea.
  - Exponer `tomar_tarea` y `liberar_tarea` en el servidor MCP.

## Decisiones tomadas (2026-12-27)

- **Propagación de origen hasta `EventoOutbox`:** persistir `tokenPersonalId` / `clienteNombre` también en `EventoOutbox` desde la migración de Ola 1 para que los webhooks de [04](04-webhooks-y-agentes-reactivos.md) puedan detectar bucles infinitos sin perder contexto al despachar.
- **Tokens acotados a organización/proyecto:** cuando un token tiene `organizacionIds`/`proyectoIds`, **bloquear el acceso a datos personales** del dueño y aplicar el filtrado en la capa de visibilidad/repositorios (no solo en `AuthMiddleware`, ya que `/api/tareas/{id}`, `/api/notas/{id}`, `/api/tareas/pendientes` y `/api/busqueda` no llevan el proyecto en la URL).
- **Caducidad por defecto:** **90 días** al crear tokens manuales (configurable en la UI).
- **Política `exigirRevision`:** aplica tanto a ediciones individuales como a **`POST /api/tareas/lote`**, y además **prohíbe borrado definitivo** (solo enviar a papelera).
- **Expiración de `claim` / `lease`:** TTL por defecto de **60 minutos** (renovable); al vencer, la tarea programada **solo libera el candado** y registra un evento en la actividad sin revertir el estado de la tarea.

## Preguntas abiertas para indagar

- ¿Conviene modelar las identidades de agentes solo como `TokenPersonal` del usuario (lo más simple hoy) o también contemplar en el futuro cuentas "bot" de organización (que no dependan del empleado que las creó)?

## Tareas candidatas para Cosmoflow

- [ ] Extender `ContextoPeticion` y `AuthMiddleware` con `tokenPersonalId` y `clienteNombre`
- [ ] Registrar el origen (sesión vs. token/cliente) en `Auditoria`, `ComentarioTarea` y actividad, mostrándolo en UI (web y desktop)
- [ ] Separar alcances `releases`, `tickets`, `busqueda` y `metricas` en `auth/domain/alcances.ts` con sus tests
- [ ] Actualizar la UI de gestión de tokens personales para los nuevos alcances y presets rápidos
- [ ] Añadir caducidad opcional y restricción por `organizacionIds`/`proyectoIds` a `TokenPersonal` (incluyendo filtrado en listados globales)
- [ ] Implementar flag `exigirRevision` en `TokenPersonal` para forzar `en_revision` al completar tareas desde agentes
- [ ] Diseñar e implementar `tomar` / `liberar` / `renovar` (`claim`/`lease`) atómico con tarea de expiración en `Scheduler`
- [ ] Exponer `tomar_tarea` y `liberar_tarea` en MCP y cubrir flujos de concurrencia en tests e2e
