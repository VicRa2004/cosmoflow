# 01 — Paridad MCP, ingeniería de contexto y refactor del módulo

- **Pilar:** AX (Agentes de IA)
- **Ola sugerida:** 1 (Quick wins)
- **Impacto / Esfuerzo:** Muy alto / Bajo-Medio
- **Dependencias:** Ninguna (conviene coordinar con [02 — Concurrencia, errores y API](02-concurrencia-errores-y-api.md) para los filtros/proyecciones ligeras de tareas y con [03 — Gobernanza y seguridad](03-gobernanza-y-seguridad-agentes.md) para los alcances nuevos).
- **Tareas en Cosmoflow:** `#558` (coordinado con `#388`, `#487` y `#427`).

## Objetivo y por qué importa

Hoy un agente conectado por MCP puede gestionar tareas y notas personales con fluidez, pero choca con tres cuellos de botella en proyectos de software reales:

1. **Brecha de paridad** entre lo que ya ofrece la API REST y lo que expone MCP (especialmente notas de proyecto, tickets, releases, métricas y lote).
2. **Desperdicio de contexto y riesgo de sobrescritura** por encadenar 5–7 llamadas para entender un proyecto/tarea, recibir `contenido` completo en listados y reemplazar textos o arrays enteros al editar.
3. **Deuda técnica creciente** en un único archivo `herramientas.ts` con enums duplicados manualmente.

Cerrar esta brecha reduce tokens, latencia, llamadas fallidas y errores silenciosos de truncamiento en agentes como Claude, Claude Code, ChatGPT, OpenCode o Antigravity.

## Estado actual en Cosmoflow

- `backend/src/modules/mcp/infrastructure/herramientas.ts` tiene más de 1,150 líneas (1,158 líneas) y concentra casi todas las herramientas, prompts, recursos y vistas.
- En ese archivo se duplican a mano enums de otros módulos (por ejemplo `ESTADOS`, `ESTADOS_RECORDATORIO`, `TIPOS_REPETICION`), porque el MCP no importa internos de otros módulos (regla de `dependency-cruiser`).
- `buscar_notas` solo llama a `GET /api/notas?busqueda=...` sin exponer `proyectoId`, `carpetaId` ni `tagId`, por lo que un agente puede **crear** una nota de proyecto (`crear_nota` sí acepta `proyectoId`), pero no puede **buscarla ni listarla** en ese proyecto.
- No se exponen vía MCP:
  - `/api/notas/indice`, `/api/notas/{id}/enlaces-entrantes` ni `/api/notas/{id}/versiones`.
  - `/api/busqueda` (módulo `busqueda`, tampoco incluido en `backend/src/modules/auth/domain/alcances.ts`).
  - `/api/organizaciones/{id}/tickets` (módulo `ticket`).
  - `/api/organizaciones/{id}/proyectos/{proyectoId}/releases` (módulo `release`).
  - `POST /api/tareas/lote` (la skill `planear-semana` obliga a actualizar tareas una por una).
  - `/api/tareas/metricas`, `/api/tareas/estadisticas` y endpoints de actividad de tarea/organización.
- `comentar_tarea` no acepta `padreId` (aunque el modelo `ComentarioTarea` en `backend/prisma/schema.prisma` sí soporta respuestas en hilo de 1 nivel) y no existe herramienta para editar comentarios propios.
- En `tareaDtoSchema` (`backend/src/modules/tarea/infrastructure/http/schemas/tareaSchemas.ts`), `GET /api/tareas` siempre devuelve `contenido` completo (hasta 100 KB por tarea).

## Propuesta de mejora

### 1. Cerrar la brecha de paridad MCP

- **Notas de proyecto y conocimiento:**
  - Ampliar `buscar_notas` con `proyectoId`, `carpetaId` y `tagId`.
  - Añadir `listar_indice_notas` (sobre `GET /api/notas/indice`), `enlaces_entrantes_nota` (`GET /api/notas/{id}/enlaces-entrantes`) y `listar_versiones_nota` / `obtener_version_nota` (`GET /api/notas/{id}/versiones`).
- **Búsqueda global:**
  - Añadir `buscar_global` sobre `GET /api/busqueda?q=` (y registrar el alcance correspondiente en `alcances.ts`; ver documento `03`).
- **Tickets de soporte:**
  - Añadir `listar_tickets`, `obtener_ticket`, `responder_ticket` (con flag `interno` explícito y descripción clara para evitar filtrar notas internas al cliente), `actualizar_ticket` y `convertir_ticket_a_tarea` / `vincular_tarea_ticket`.
- **Releases y Builds:**
  - Añadir `listar_releases`, `obtener_release`, `crear_release` y `actualizar_release` (ideal para que un agente prepare borradores y redacte release notes).
- **Operaciones en lote:**
  - Añadir `accion_lote_tareas` sobre `POST /api/tareas/lote` (estado, prioridad, agregar/quitar tag) y actualizar la skill `planear-semana` cuando aplique.
- **Métricas, estadísticas y actividad:**
  - Añadir `obtener_estadisticas_tareas`, `obtener_metricas` y `obtener_actividad` (de tarea y de organización) para retrospectivas, standups y resúmenes sin descargar cientos de tareas.
- **Comentarios en hilo:**
  - Añadir `padreId` opcional a `comentar_tarea` y crear `editar_comentario` para corregir o ampliar comentarios propios.

### 2. Ingeniería de contexto (menos tokens y menos round-trips)

- **Herramientas de bootstrap en una sola llamada:**
  - `contexto_proyecto(proyectoId)`: devuelve resumen del proyecto, estado/fechas, integrantes/miembros, tags de la organización, índice de notas (sin cuerpo), tareas activas compactas y último release.
  - `contexto_tarea(id)`: devuelve la tarea completa, sus dependencias (y dependientes si aplica), comentarios, adjuntos y referencias/notas relacionadas (cuando exista vínculo; ver documento `10`).
- **Modo compacto en listados:**
  - Soportar `incluirContenido=false` (o `resumen=true`) en `GET /api/tareas`, `listar_tareas` y `listar_pendientes` para devolver solo metadatos (id, título, estado, prioridad, fechas, responsables, tags, subtareas count, `bloqueada`) sin los hasta 100 KB de Markdown por tarea.

### 3. Edición incremental segura (parches)

- Para **notas y descripción de tareas**, añadir herramientas/operaciones incrementales que eviten reenviar todo el documento:
  - `anexar_contenido` (añade Markdown al final, opcionalmente con encabezado).
  - `reemplazar_fragmento` (búsqueda exacta con verificación de coincidencia única, estilo *search & replace*, fallando claramente si el fragmento no existe o es ambiguo).
- Para **arrays que hoy reemplazan toda la lista** (`tagIds`, `responsableIds`, `dependeDeIds`):
  - Añadir opciones aditivas/sustractivas (`agregarTagIds`, `quitarTagIds`, `agregarResponsableIds`, `quitarResponsableIds`) o herramientas dedicadas para evitar pérdidas accidentales cuando el agente omite un elemento existente.

### 4. Refactor modular de `backend/src/modules/mcp/`

- Dividir `infrastructure/herramientas.ts` en archivos pequeños por subdominio bajo `infrastructure/herramientas/` (ej. `tareas.ts`, `notas.ts`, `proyectos.ts`, `organizaciones.ts`, `tickets.ts`, `releases.ts`, `recordatorios.ts`, `adjuntos.ts`, `busqueda.ts`, `prompts.ts`, `recursos.ts`, `vistas.ts`).
- Exportar las constantes de dominio necesarias (`ESTADOS_TAREA`, `PRIORIDADES_TAREA`, `ESTADOS_RECORDATORIO`, `TIPOS_REPETICION`, etc.) desde el `index.ts` público de cada módulo para respetar `dependency-cruiser` sin duplicar listas a mano.
- Añadir pruebas e2e en `McpRouter.e2e.spec.ts` para cada nueva herramienta y actualizar `infrastructure/instrucciones.ts` y las skills en `infrastructure/skills/`.

## Decisiones tomadas (2026-12-27)

- **Modo compacto (`incluirContenido`):** `incluirContenido=false` será el valor **por defecto solo en MCP** (`listar_tareas`, `listar_pendientes`). En REST se mantiene completo por defecto para no romper la precarga offline de `mobile/` y `desktop/`, soportando `?incluirContenido=false` explícito.
- **Control de explosión de herramientas en MCP:** filtrar el registro de tools según los **alcances del token** (y nunca exponer tools internas a miembros `tipo = cliente`, ADR 0009) y **consolidar operaciones** (una sola tool `editar_contenido` con modo `anexar | reemplazar`, y cambios aditivos/sustractivos de tags/responsables integrados en `actualizar_tarea`).
- **Alineación con el backlog existente:** coordinar la división de `herramientas.ts` con `#388`, los releases + subida de artefactos con `#487` y las tools de tickets con `#427`.

## Preguntas abiertas para indagar

- ¿Qué tamaño máximo de respuesta deben tener `contexto_proyecto` y `contexto_tarea` (ej. cuántas tareas activas, cuántos comentarios, cuántas notas en el índice)?
- Para `editar_contenido` (`reemplazar`), ¿debe vivir solo en MCP (haciendo `GET` + reemplazo + `PUT` con concurrencia optimista del documento `02`) o también como endpoint/operación en la API REST?
- ¿Qué nuevas MCP Apps (`ui://cosmoflow/*`) aportarían más valor (p. ej. vista de tablero de proyecto o ficha de ticket)?

## Tareas candidatas para Cosmoflow

- [ ] Exportar constantes/enums de dominio (`ESTADOS_TAREA`, `PRIORIDADES_TAREA`, etc.) desde los `index.ts` públicos y eliminar duplicados en MCP
- [ ] Dividir `backend/src/modules/mcp/infrastructure/herramientas.ts` en módulos por subdominio manteniendo intactos los tests e2e
- [ ] Ampliar `buscar_notas` con `proyectoId`, `carpetaId` y `tagId`, y añadir `listar_indice_notas`, `enlaces_entrantes_nota` y consulta de versiones
- [ ] Añadir soporte `padreId` en `comentar_tarea` y crear la herramienta `editar_comentario`
- [ ] Exponer `buscar_global` en MCP (coordinado con alcance `busqueda:leer`)
- [ ] Exponer herramientas MCP para `ticket` (`listar`, `obtener`, `responder`, `actualizar`, `convertir/vincular`) con guardia explícita para notas internas
- [ ] Exponer herramientas MCP para `release` (`listar`, `obtener`, `crear`, `actualizar`)
- [ ] Exponer `accion_lote_tareas`, `obtener_estadisticas_tareas`, `obtener_metricas` y `obtener_actividad` en MCP
- [ ] Añadir proyección ligera (`incluirContenido=false`) en `GET /api/tareas`, `listar_tareas` y `listar_pendientes`
- [ ] Implementar herramientas compuestas `contexto_proyecto` y `contexto_tarea`
- [ ] Implementar edición incremental de contenido (`anexar_contenido`, `reemplazar_fragmento`) y cambios aditivos/sustractivos de tags y responsables
- [ ] Actualizar `instrucciones.ts`, skills en `infrastructure/skills/` y `McpRouter.e2e.spec.ts`
