# 02 — Concurrencia optimista, códigos de error y ergonomía de API

- **Pilar:** AX + DX
- **Ola sugerida:** 1 (Quick wins)
- **Impacto / Esfuerzo:** Alto / Bajo-Medio
- **Dependencias:** Ninguna (sirve de base para [03 — Gobernanza y seguridad](03-gobernanza-y-seguridad-agentes.md), [06 — Integración Git](06-integracion-git-y-claves-proyecto.md) y [07 — CLI](07-cli-y-contexto-repositorio.md)).
- **Tareas en Cosmoflow:** `#559`.

## Objetivo y por qué importa

Cuando **humanos** (web, móvil y escritorio, incluyendo colas sin conexión), **scripts/CI** y **agentes de IA** interactúan sobre las mismas tareas y notas al mismo tiempo, la API necesita ser determinista y segura frente a colisiones:

- Evitar que dos ediciones concurrentes se sobrescriban silenciosamente.
- Permitir que clientes programáticos reaccionen a errores por código estable en vez de parsear mensajes en español.
- Ofrecer filtros suficientes para consultas precisas (ej. "tareas listas para tomar sin bloqueos ni dueño") sin descargar páginas enteras.
- Garantizar reintentos seguros (`Idempotency-Key`) ante cortes de red o reintentos automáticos de agentes.

## Estado actual en Cosmoflow

- **Sin control de concurrencia optimista:** ni `Tarea` ni `Nota` en `backend/prisma/schema.prisma` tienen columna `version`. En `ActualizarTareaUseCase` y `ActualizarNotaUseCase` (`backend/src/modules/tarea/application/useCases/ActualizarTareaUseCase.ts` y `backend/src/modules/nota/application/useCases/ActualizarNotaUseCase.ts`), aplica *last-write-wins* silencioso. (`Nota` bloquea la fila solo durante la transacción de guardado del historial, no frente a lecturas previas.)
- **Errores sin código estable:** `BaseError` (`backend/src/core/shared/domain/error/BaseError.ts`) solo almacena `message` y `code` HTTP. El manejador global de `backend/src/core/shared/infrastructure/http/server.ts` y `BaseController` devuelven texto libre `{ error: "..." }` sin un identificador de máquina.
- **Filtros limitados en tareas:** `obtenerTareasSchema` (`backend/src/modules/tarea/infrastructure/http/schemas/tareaSchemas.ts`) no permite filtrar por `prioridad`, `bloqueada`, `sinAsignar`, `venceDesde`/`venceHasta`, `actualizadaDesde`, ni múltiples estados o tags; además `asignadas`, `asignadasPorMi` y `porRevisar` no se pueden combinar con un `proyectoId` o `organizacionId`.
- **Idempotencia parcial:** el middleware `idempotencia` (`backend/src/core/shared/infrastructure/http/idempotencia.ts`) solo está montado en `POST /api/tareas` y `POST /api/notas`. No cubre comentarios, creación de proyectos, tickets, releases ni acciones en lote.
- **Rate limit básico:** `rateLimit.ts` existe en `core/shared/infrastructure/http/`, pero conviene estandarizar cabeceras de cuota para clientes automáticos (CLI, agentes y webhooks).

## Propuesta de mejora

### 1. Concurrencia optimista (`version` / `ETag` + `If-Match`)

- Añadir campo `version Int @default(1)` en `Tarea` y `Nota` (incrementado en cada actualización real dentro de `uow.ejecutar`).
- Exponer `version` en los DTOs (`TareaDto`, `NotaDto`) y devolver `ETag: "v<version>"` en los `GET`/`PUT` por id.
- Aceptar `versionEsperada` en el cuerpo **o** cabecera estándar `If-Match` en `PUT /api/tareas/{id}` y `PUT /api/notas/{id}` (opcional al inicio para no romper clientes viejos; obligatorio o recomendado en MCP, CLI y colas offline).
- Si la versión no coincide, responder **`409 Conflict`** con `codigo: "CONFLICTO_VERSION"` y el estado vigente (`actual`) para que el cliente o el agente pueda hacer merge o reintentar sobre datos frescos.
- Reflejar la detección de conflictos en las colas sin conexión de `mobile/` y `desktop/` (actualmente `desktop/src/offline.rs` ya se detiene ante `409`).

### 2. Códigos de error estables para máquinas

- Extender `BaseError` para admitir opcionalmente `codigo?: string` y `detalles?: Record<string, unknown>`, manteniendo retrocompatibilidad con los errores existentes.
- Respuesta JSON consistente en `BaseController` y `server.ts`:
  ```json
  {
    "error": "No se puede completar la tarea mientras tenga dependencias pendientes.",
    "codigo": "TAREA_BLOQUEADA",
    "detalles": { "dependenciaIds": [12, 18] },
    "requestId": "..."
  }
  ```
- Definir un catálogo documentado en OpenAPI de códigos clave: `CONFLICTO_VERSION`, `TAREA_BLOQUEADA`, `DEPENDENCIA_CICLICA`, `SIN_ALCANCE`, `SIN_PERMISO_RECURSO`, `NO_ENCONTRADO`, `TAREA_YA_TOMADA`, `VALIDACION_FALLIDA`, `LIMITE_EXCEDIDO`.
- Reenviar `codigo` y `detalles` en las respuestas de error del servidor MCP (`mensajeDeError` en `McpController.ts`).

### 3. Filtros y proyecciones faltantes en `GET /api/tareas`

- Añadir a `obtenerTareasSchema` (y soportar en `PrismaTareaRepository` y en el MCP):
  - `prioridad` (un valor o lista separada por comas).
  - `bloqueada` (`true` / `false`) — clave para listar tareas *"listas para tomar"*.
  - `sinAsignar` (`true`).
  - `estado` múltiple (ej. `estado=pendiente,en_progreso`).
  - `tagId` múltiple (y definir si opera como `AND` u `OR`).
  - `venceDesde` / `venceHasta` (ya existen en `/pendientes`, llevarlos también a `/tareas`).
  - `actualizadaDesde` (ISO timestamp) para sincronización incremental de CLI, clientes offline y agentes.
  - `incluirContenido=false` (proyección ligera; ver documento `01`).
- Evaluar permitir combinar `asignadas` / `porRevisar` con `organizacionId` / `equipoId` / `proyectoId`.

### 4. Idempotencia generalizada

- Reutilizar el middleware `idempotencia` (`Idempotency-Key`) en:
  - `POST /api/tareas/{id}/comentarios`
  - `POST /api/tareas/lote`
  - `POST /api/organizaciones/{id}/proyectos`
  - `POST /api/organizaciones/{id}/tickets` y `POST /api/organizaciones/{id}/tickets/{ticketId}/mensajes`
  - `POST /api/organizaciones/{id}/proyectos/{proyectoId}/releases`
- Documentar en OpenAPI la cabecera `Idempotency-Key` en todos estos endpoints y considerar almacenar un hash del cuerpo para responder `409`/`422` si la misma clave se reutiliza con distinto payload.

### 5. Cabeceras estándar de Rate Limit

- Asegurar que `rateLimit.ts` (y su eventual migración a Redis según `../escalado.md`) emita cabeceras estándar (`RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` y `Retry-After` en respuestas `429`).
- Evaluar límites diferenciados por sesión humana vs. token personal / endpoint `/mcp`.

## Decisiones tomadas (2026-12-27)

- **Concurrencia optimista (`version` / `If-Match`):** empezar solo con **`Tarea` y `Nota`**. La validación será **opt-in** inicialmente (solo valida si llega `If-Match` o `versionEsperada`) para no atascar las colas sin conexión actuales de `mobile/` y `desktop/` (que hoy se detienen ante `409`); MCP y CLI la enviarán siempre.
- **Formato de errores unificado:** al extender `BaseError` con `codigo` y `detalles`, unificar también las respuestas de `AuthMiddleware` (`{ success: false, error }`) y `BaseController` en un formato estable `{ error, codigo, detalles?, requestId }`.
- **Filtros en `GET /api/tareas`:** `tagId` múltiple opera como **intersección (`AND`)** y se permite **combinar `asignadas`/`porRevisar` con `organizacionId`, `equipoId` y `proyectoId`**. `incluirContenido` se mantiene `true` por defecto en REST (compacto por defecto solo en MCP).

## Preguntas abiertas para indagar

- ¿Qué estrategia de UX queremos en `desktop/` y `mobile/` cuando una sincronización offline choque con un `409 CONFLICTO_VERSION` (diff lado a lado, guardar copia o elegir versión)?
- ¿Incluir `hashPayload` en `ClaveIdempotencia` requiere migración inmediata o se puede hacer junto con la ampliación de rutas?

## Tareas candidatas para Cosmoflow

- [ ] Añadir columna `version` a `Tarea` y `Nota` en `schema.prisma` (migración hacia adelante)
- [ ] Implementar validación optimista (`If-Match` / `versionEsperada`) y `ETag` en `Tarea` y `Nota`, devolviendo `409 CONFLICTO_VERSION` con el estado actual
- [ ] Actualizar `BaseError`, `BaseController`, `server.ts` y `McpController` para incluir `codigo` estable y `detalles` estructurados (reflejado en OpenAPI)
- [ ] Catalogar y asignar códigos estables en los errores de dominio de `tarea`, `nota`, `auth`, `proyecto`, `ticket` y `release`
- [ ] Ampliar `obtenerTareasSchema` y `PrismaTareaRepository` con filtros `prioridad`, `bloqueada`, `sinAsignar`, `venceDesde`/`venceHasta`, `actualizadaDesde`, múltiples estados/tags e `incluirContenido`
- [ ] Evaluar y habilitar combinación de `asignadas`/`porRevisar` con `organizacionId`, `equipoId` y `proyectoId`
- [ ] Extender el middleware `idempotencia` a comentarios, lote de tareas, proyectos, tickets, mensajes de ticket y releases (documentando en OpenAPI)
- [ ] Estandarizar cabeceras `RateLimit-*` y `Retry-After` en `rateLimit.ts` y cubrirlo con tests
- [ ] Regenerar `schema.gen.ts` (`pnpm gen:api`) y añadir tests unitarios y e2e para `409`, `codigo` y filtros nuevos
