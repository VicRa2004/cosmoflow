# 09 — Ciclo cerrado Soporte → Tareas → Releases, Triaje y Chats

- **Pilar:** Gestión de proyectos de software
- **Ola sugerida:** 3 (Evolución de producto)
- **Impacto / Esfuerzo:** Alto / Medio
- **Dependencias:** [01 — Paridad MCP y contexto](01-mcp-paridad-y-contexto.md), [04 — Webhooks salientes](04-webhooks-y-agentes-reactivos.md) y opcionalmente [08 — Hitos, ciclos y jerarquía](08-hitos-ciclos-y-jerarquia-software.md).
- **Tareas en Cosmoflow:** `#568` (coordinado con `#383` para Chats ADR 0007).

## Objetivo y por qué importa

Cosmoflow ya tiene las piezas separadas del ciclo real de un producto de software: **soporte (`ticket`)**, **trabajo interno (`tarea`)**, **versiones (`release`)**, **monitoreo de errores (túnel a GlitchTip)** y el diseño de **chats ([ADR 0007](../decisions/0007-chats-de-organizacion.md))**.

Conectarlas en un flujo continuo elimina trabajo administrativo repetitivo para los desarrolladores y evita que se pierdan bugs o acuerdos técnicos entre canales.

## Estado actual en Cosmoflow

- `Ticket` (`backend/prisma/schema.prisma`) ya se puede convertir/vincular a `Tarea` mediante `TicketTarea`.
- `Release` (`backend/prisma/schema.prisma`) guarda `version`, `titulo`, `notas`, `estado` (`borrador | publicado | archivado`) y `ArtefactoRelease`, pero **no** tiene relación con las `Tarea`s ni los `Ticket`s incluidos en esa versión.
- `backend/src/core/shared/infrastructure/http/server.ts` expone un túnel `/api/monitoreo` hacia GlitchTip para capturar errores del frontend, pero no existe un flujo para convertir alertas/issues de GlitchTip en tareas dentro de Cosmoflow.
- No existe una bandeja unificada de **Triaje** por proyecto para revisar entradas nuevas (tickets, borradores creados por agentes, alertas externas).
- El **ADR 0007** (`../decisions/0007-chats-de-organizacion.md`) define la arquitectura de chats por organización/equipo/proyecto, mencionando herramientas MCP (`listar_mensajes`, `enviar_mensaje`) en su hoja de ruta posterior.

## Propuesta de mejora

### 1. Cerrar el ciclo `Ticket` → `Tarea` → `Release`

- **Modelo `ReleaseTarea`:**
  - Tabla intermedia (`organizacionId`, `releaseId`, `tareaId`) con FK compuestas para impedir cruzar organizaciones (mismo patrón que `TicketTarea`).
  - Opcionalmente permitir asociar un `Hito` (`08`) a un `Release` para poblar sus tareas automáticamente.
- **Generación automática de Release Notes / Changelog:**
  - Endpoint `POST /api/organizaciones/{id}/proyectos/{proyectoId}/releases/{releaseId}/generar-notas` (y herramienta MCP equivalente).
  - Agrupa las tareas del release por `tipo` (`feature`, `bug`, `mejora`, `deuda`) o tags configurados, usando su código `COSMO-142` si existe (`06`), y genera Markdown compatible con *Keep a Changelog* editable antes de publicar.
- **Aviso automático a `Ticket`s resueltos:**
  - Al cambiar un `Release` a `estado = publicado`, detectar todos los `Ticket`s vinculados a las tareas incluidas en ese release (vía `TicketTarea` + `ReleaseTarea`).
  - Ofrecer una opción (o borrador automático para revisión humana) que publique un mensaje en el ticket —*«Incluido en la versión v0.19.0»*— y/o proponga marcar el ticket como `resuelto` (siempre cuidando de no filtrar detalles internos ni otras tareas).

### 2. Bandeja de Triaje por proyecto

- Vista dedicada (**Triaje**) dentro de la página del proyecto para procesar todo lo nuevo sin contaminar el tablero activo:
  - **Tickets nuevos** aún sin tarea vinculada ni responsable.
  - **Tareas borrador/propuestas** creadas por agentes de IA (p. ej. con estado o marca de triaje) antes de aceptarlas en el backlog.
  - **Alertas de monitoreo (GlitchTip):** webhook entrante opcional (`/api/integraciones/glitchtip/{proyectoId}`, autenticado por secreto) que crea o agrupa una entrada de triaje con stack/enlace al issue de GlitchTip, convertible a tarea de tipo `bug` con 1 clic (con deduplicación por `issueId`).
- Acciones rápidas de triaje: **Aceptar** (asignar prioridad/hito/responsable), **Convertir en tarea**, **Vincular a existente** o **Descartar/Archivar**.

### 3. Consideraciones AX/DX para el ADR 0007 (Chats)

Cuando se implemente el módulo `chat` definido en `../decisions/0007-chats-de-organizacion.md`, incorporar desde el diseño inicial:

- **Conversión directa en 1 clic:** *"Mensaje → Crear tarea"* y *"Mensaje → Guardar como nota / ADR"* (arrastrando enlace al mensaje original y menciones).
- **Herramientas MCP acotadas** (ya contempladas como fase posterior en el ADR): `listar_mensajes` (con paginación por cursor para no saturar contexto) y `enviar_mensaje` (con trazabilidad de actor/token del documento `03`).
- **Menciones `@agente` o webhooks:** permitir que un webhook (`04`) reaccione a mensajes con mención a un bot o comando explícito para capturar decisiones técnicas del chat y convertirlas en tareas o notas.

## Decisiones tomadas (2026-12-27)

- **Aviso a tickets al publicar un `Release`:** siempre con **confirmación humana** (borrador revisable / checkbox en el diálogo de publicación del release), nunca envío automático ciego a clientes.
- **Triaje sin modificar `EstadoTarea`:** añadir un **flag booleano `enTriaje`** en `Tarea` (combinado en la vista de Triaje con tickets sin tarea y alertas de GlitchTip) para no romper Kanban, Pendientes, métricas ni los enums de `mobile/` y `desktop/`.
- **Coordinación con Chats (`#383` · ADR 0007):** exportar el emisor SSE desde `tiempo-real`, aplicar filtro `tipo: "interno"` (ADR 0009) en todos los destinatarios de chat y respetar alcances por proyecto (`#563`) en las tools MCP de chat.

## Preguntas abiertas para indagar

- ¿Cómo autentica exactamente GlitchTip sus webhooks salientes en nuestro despliegue (secreto en URL/header) y cuándo reabrir una tarea si un error ya resuelto reaparece?
- ¿Es preferible vincular `Release` directamente a `Tarea` (`ReleaseTarea`), o también enlazar `Release` ↔ `Hito` (`08`) para poblar las tareas automáticamente?

## Tareas candidatas para Cosmoflow

- [ ] Crear modelo Prisma `ReleaseTarea` (con FK compuestas por `organizacionId`) y UI para asociar tareas a un release
- [ ] Implementar generador automático de notas de release / changelog en Markdown (API + botón en web/desktop + MCP)
- [ ] Implementar flujo al publicar release para detectar tickets vinculados y generar aviso/borrador de resolución
- [ ] Diseñar endpoint webhook entrante para alertas de GlitchTip con validación de firma/secreto y deduplicación por `issueId`
- [ ] Construir la vista/bandeja de **Triaje** en proyecto (tickets nuevos, tareas propuestas por agentes y alertas externas)
- [ ] Al abordar [ADR 0007](../decisions/0007-chats-de-organizacion.md), añadir requisitos de conversión *Mensaje → Tarea/Nota*, `listar_mensajes` / `enviar_mensaje` en MCP y respeto de alcances por proyecto
