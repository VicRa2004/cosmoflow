# Mejoras propuestas para Cosmoflow (AX, DX y gestión de software)

Esta carpeta documenta las mejoras arquitectónicas y de producto pensadas para convertir a **Cosmoflow** en la herramienta más óptima posible para **agentes de IA (AX)**, **desarrolladores (DX)** y **gestión de proyectos de software**.

Cada propuesta vive en su propio documento para poder indagarla por separado (decisiones de esquema, API, seguridad, UX) antes de crear las tareas correspondientes en el Cosmoflow desplegado.

## Cómo usar esta carpeta

1. **Elegir un documento** según la ola o prioridad actual.
2. **Resolver las preguntas abiertas** de la sección `## Preguntas abiertas para indagar` (y, si aplica una decisión no negociable o arquitectónica, registrar un ADR nuevo en `../decisions/`).
3. **Convertir el checklist** de `## Tareas candidatas para Cosmoflow` en tareas (o épicas/subtareas) dentro de Cosmoflow, enlazando el documento como contexto.
4. **Actualizar el estado** de cada iniciativa o enlazar los IDs creados una vez que entren al backlog.

## Línea base actual de Cosmoflow

Cosmoflow (`v0.18.0`+) ya cuenta con una base sólida sobre la que se apoyan estas propuestas:

- **Arquitectura hexagonal modular** en `backend/` (Bun + Hono + Prisma 7 + PostgreSQL) con verificación automática de capas (`dependency-cruiser`) y `knip`.
- **Contrato OpenAPI tipado de punta a punta** (`@hono/zod-openapi` → `frontend/src/core/api/schema.gen.ts`).
- **Servidor MCP** (`backend/src/modules/mcp/`) con OAuth 2.1 + PKCE, registro dinámico, MCP Apps (`mostrar_pendientes`, `mostrar_tarea`, `mostrar_nota`) y Skills (`io.modelcontextprotocol/skills`, SEP-2640).
- **Eventos confiables y tiempo real:** `eventos-outbox` transaccional (`EventoOutbox`), `auditoria` suscrita a `"*"` y stream SSE por usuario (`tiempo-real`).
- **Flujo de ingeniería ya iniciado:** tareas con estado `en_revision` y `revisorId`, dependencias bloqueantes (`DependenciaTarea`), notas Markdown estilo Obsidian con wikilinks (`[[Título]]`) e historial de versiones (`NotaVersion`), módulo de `release` con artefactos, y soporte a clientes con `ticket` (ADR [0009](../decisions/0009-clientes-de-soporte.md)).
- **Clientes multiplataforma:** web/PWA (React 19 + TanStack Suite), móvil (Flutter con modo sin conexión en SQLite) y escritorio nativo (`desktop/`, Rust + GPUI con modo sin conexión y SSE).

## Índice de propuestas

| Archivo | Pilar | Ola | Resumen | Depende de | Tareas en Cosmoflow |
| --- | --- | --- | --- | --- | --- |
| [01-mcp-paridad-y-contexto.md](01-mcp-paridad-y-contexto.md) | AX (Agentes de IA) | 1 | Paridad MCP (notas de proyecto, búsqueda, tickets, releases, lote, métricas), bootstrap de contexto, parches incrementales y división de `herramientas.ts`. | — | `#558` (coord. `#388`, `#487`, `#427`) |
| [02-concurrencia-errores-y-api.md](02-concurrencia-errores-y-api.md) | AX + DX | 1 | Concurrencia optimista (`version` / `If-Match`), códigos de error estables, filtros faltantes en tareas, idempotencia ampliada y cabeceras de rate limit. | — | `#559` |
| [03-gobernanza-y-seguridad-agentes.md](03-gobernanza-y-seguridad-agentes.md) | AX (Seguridad) | 1 y 2 | Trazabilidad humano vs. agente, alcances granulares, tokens acotados por organización/proyecto, revisión humana obligatoria y `claim`/`lease` atómico. | `02` (para conflictos `409` en `claim`) | `#560` (Ola 1), `#563` (Ola 2) |
| [04-webhooks-y-agentes-reactivos.md](04-webhooks-y-agentes-reactivos.md) | AX + DX | 2 | Webhooks salientes firmados (`HMAC-SHA256`) sobre `eventos-outbox` para disparar agentes, CI y automatizaciones externas. | `03` (trazabilidad / tokens) | `#564` |
| [05-busqueda-hibrida-y-memoria.md](05-busqueda-hibrida-y-memoria.md) | AX + DX | 2 | Full-Text Search con `tsvector` + `pg_trgm` (incluyendo comentarios, subtareas y tickets); fase `pgvector` pospuesta. | `01` (herramienta MCP de búsqueda) | `#565` (coord. `#355`, `#427`) |
| [06-integracion-git-y-claves-proyecto.md](06-integracion-git-y-claves-proyecto.md) | DX + Gestión | 2 | Claves cortas de proyecto (`COSMO-142`), vínculo con repositorios GitHub, webhook entrante para PRs/checks y transiciones automáticas. | `02` (códigos de error e idempotencia) | `#561` |
| [07-cli-y-contexto-repositorio.md](07-cli-y-contexto-repositorio.md) | DX + AX | 2 | CLI oficial (`cflow` en TypeScript/Bun) con salida `--json`, archivo `.cosmoflow.json` en cada repo, `notes pull/push`, `release publish` y `context` para agentes. | `02`, `03`, `06` (para usar claves `COSMO-142`) | `#567` |
| [08-hitos-ciclos-y-jerarquia-software.md](08-hitos-ciclos-y-jerarquia-software.md) | Gestión de software | 3 | Hitos opcionales (sin Ciclos inicialmente), jerarquía de épicas de 1 nivel (`tareaPadreId`), prioridad `urgente`, tipo de tarea y tallas `XS..XL`. | `02` | `#562` |
| [09-ciclo-soporte-releases-triaje-y-chats.md](09-ciclo-soporte-releases-triaje-y-chats.md) | Gestión de software | 3 | Vínculo `Ticket` → `Tarea` → `Release` con changelog automático, bandeja de triaje (`enTriaje`, incluyendo GlitchTip) y criterios AX/DX para [ADR 0007](../decisions/0007-chats-de-organizacion.md). | `01`, `04`, `08` | `#568` (coord. `#383`) |
| [10-ux-desarrolladores-web-y-desktop.md](10-ux-desarrolladores-web-y-desktop.md) | DX | 3 | Enlaces bidireccionales Tarea ↔ Nota (`EnlaceEntidad`), atajos de teclado estilo Linear en web y desktop, Shiki/TanStack Highlight y diagramas Mermaid en web. | `06` (para `#COSMO-142`) | `#566` |

## Hoja de ruta consolidada

### Ola 1 — Quick wins (alto impacto, bajo esfuerzo)

Objetivo: eliminar las fricciones inmediatas para agentes y dejar una base REST/MCP segura y predecible.

- **`01`** — Corregir `buscar_notas` (`proyectoId`, `carpetaId`, `tagId`), exponer búsqueda global, lote, tickets, releases, métricas/actividad y `padreId` en comentarios; añadir `contexto_proyecto` y `contexto_tarea`; proyectar listados sin `contenido` por defecto o bajo flag; modularizar `herramientas.ts`.
- **`02`** — Añadir `version` optimista (`409 Conflict`) en `Tarea` y `Nota`, `codigo` estable en `BaseError`, filtros faltantes en `GET /api/tareas` (`bloqueada`, `prioridad`, `sinAsignar`, `actualizadaDesde`, `incluirContenido=false`), `Idempotency-Key` en más endpoints y cabeceras de rate limit.
- **`03` (primera mitad)** — Separar alcances en `auth/domain/alcances.ts` (`releases`, `tickets`, `busqueda`, `metricas`) y propagar `tokenPersonalId` / cliente en `ContextoPeticion` y `Auditoria`.

### Ola 2 — Diferenciadores clave

Objetivo: convertir a Cosmoflow en el centro operativo de repositorios, desarrolladores y agentes autónomos.

- **`03` (segunda mitad)** — Tokens acotados por organización/proyecto (con caducidad opcional), política *"revisión humana obligatoria"* para agentes y mecanismo `claim`/`lease` atómico.
- **`04`** — Webhooks salientes firmados con `HMAC-SHA256` sobre `eventos-outbox`.
- **`05`** — Búsqueda Full-Text en PostgreSQL (`tsvector` + `ts_rank` + `pg_trgm`) extendida a comentarios, subtareas y tickets (y evaluación de `pgvector`).
- **`06`** — Claves cortas de proyecto (`COSMO-142`) e integración bidireccional con GitHub/GitLab.
- **`07`** — CLI oficial (`cf`) + `.cosmoflow.json` + sincronización Markdown + publicación de releases desde CI.

### Ola 3 — Evolución de producto

Objetivo: cerrar el ciclo completo de ingeniería de software sin caer en la pesadez de herramientas tipo Jira.

- **`08`** — Hitos/Ciclos, jerarquía `tareaPadreId`, prioridad `urgente`, tipo y estimación ligera.
- **`09`** — Ciclo cerrado `Ticket` → `Tarea` → `Release`, changelog automático, bandeja de triaje (con GlitchTip) y lineamientos AX/DX para chats (ADR 0007).
- **`10`** — Enlaces bidireccionales Tarea ↔ Nota, navegación por teclado estilo Linear y mejoras de Markdown (syntax highlighting + copiar + Mermaid).
