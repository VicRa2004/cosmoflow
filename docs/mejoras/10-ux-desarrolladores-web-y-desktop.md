# 10 — Experiencia de desarrolladores en Web y Desktop

- **Pilar:** DX (Developer Experience)
- **Ola sugerida:** 3 (Evolución de producto)
- **Impacto / Esfuerzo:** Medio-Alto / Medio
- **Dependencias:** [06 — Integración Git y claves de proyecto](06-integracion-git-y-claves-proyecto.md) (para referencias `#COSMO-142`; los enlaces por `#id` y las mejoras de Markdown/teclado pueden adelantarse sin esperar a `06`).
- **Tareas en Cosmoflow:** `#566`.

## Objetivo y por qué importa

Más allá de la API y los agentes, los desarrolladores pasan horas diarias leyendo specs, redactando ADRs, copiando bloques de código y moviendo tarjetas. Pulir la velocidad de navegación por teclado, la riqueza técnica del Markdown y el tejido de referencias cruzadas entre tareas y notas hace que Cosmoflow se sienta hecha *por y para* desarrolladores.

## Estado actual en Cosmoflow

- **Wikilinks solo entre notas:** las notas soportan `[[Título]]` y el endpoint `GET /api/notas/{id}/enlaces-entrantes` (mostrado en `EnlacesEntrantes` en web y `desktop/src/notas/wikilinks.rs`). Sin embargo, **no existen referencias bidireccionales Tarea ↔ Nota**.
- **Atajos de teclado básicos:** web tiene la paleta `Ctrl+K` (`core/components/layout/PaletaComandos`) y `desktop/src/espacio.rs` tiene `Ctrl`/`Cmd` + `1`–`7`, `,`, `K`, `N`, `R`, `Alt+←` y el atajo global `Ctrl+Alt+N`. Falta navegación contextual rápida sobre listas/tableros estilo Linear.
- **Renderizado Markdown (`ContenidoMarkdown` y `EditorMarkdown`):** ya se mejoraron las tablas en Markdown y se usa Milkdown Crepe para edición, pero conviene potenciar el soporte orientado a código y documentación técnica (resaltado de sintaxis, botón copiar en 1 clic y diagramas Mermaid).

## Propuesta de mejora

### 1. Enlaces bidireccionales Tarea ↔ Nota

- **Desde una nota hacia una tarea:** reconocer referencias `#COSMO-142` (o `#42` si no tiene clave) en `ContenidoMarkdown` y `EditorMarkdown` con autocompletado al escribir `#`, renderizándolas como chips interactivos con estado actual y navegación directa.
- **Desde una tarea o comentario hacia una nota:** habilitar autocompletado `[[Nota]]` también en la descripción y comentarios de tareas (reutilizando el componente del módulo `notas`).
- **Backlinks cruzados:**
  - En el pie de una **nota**, mostrar además de `EnlacesEntrantes` la sección **"Tareas relacionadas"** (las tareas o comentarios que la mencionan con `[[...]]`).
  - En la ficha de una **tarea**, mostrar la sección **"Notas relacionadas"** (las notas que referencian `#COSMO-142`).
  - Respetar estrictamente permisos/visibilidad (nunca filtrar notas personales de otro usuario ni notas cifradas).
- **MCP:** exponer esas relaciones en `contexto_tarea` y `contexto_proyecto` (`01`) para que los agentes naveguen automáticamente del ticket/tarea al ADR o especificación técnica.

### 2. Navegación 100% por teclado estilo Linear (Web y Desktop)

- **Atajos contextuales en listados y tableros** (desactivados cuando el foco está en un input/editor):
  - `J` / `K` (o flechas): mover foco entre filas/tarjetas.
  - `Enter` / `O`: abrir detalle.
  - `X`: seleccionar para acciones en lote.
  - `E`: cambiar estado (selector rápido).
  - `P`: cambiar prioridad.
  - `A`: asignar responsable.
  - `L`: gestionar tags.
  - `C`: crear tarea rápida en el contexto actual.
  - `B` / `Shift+B`: copiar nombre de rama (`06`) o enlace/código de la tarea.
- **Atajos de navegación (`G` + letra):**
  - `G` + `P` → Pendientes (`/dashboard`), `G` + `T` → Tareas, `G` + `N` → Notas, `G` + `C` → Calendario, `G` + `M` → Métricas.
- **Modal de ayuda (`?`)** con la lista de atajos activos según la vista actual.
- Mantener paridad entre web y `desktop/` (respetando los atajos existentes documentados en `desktop/AGENTS.md`).

### 3. Markdown técnico: código y diagramas Mermaid

- **Bloques de código en `ContenidoMarkdown` (web) y vista lectura (desktop):**
  - Resaltado de sintaxis ligero y compatible con tema claro/oscuro («Noche índigo» en `frontend/src/index.css`).
  - Etiqueta discreta del lenguaje y **botón de copiar en 1 clic** con feedback visual.
- **Diagramas Mermaid:**
  - Renderizar bloques ```` ```mermaid ```` de forma diferida (*lazy load* para no inflar el bundle inicial) en lectura de notas, tareas y comentarios.
  - Incluir fallback legible al código fuente si el diagrama tiene errores de sintaxis o el usuario está sin conexión.
  - Respetar el tema claro/oscuro activo (`data-tema`).

## Decisiones tomadas (2026-12-27)

- **Backlinks Tarea ↔ Nota persistidos:** crear tabla índice **`EnlaceEntidad`** actualizada al guardar tareas, comentarios y notas (evita escaneos regex al consultar y acelera tanto la UI como `contexto_tarea` en `#558`).
- **Resaltado de sintaxis en web:** usar **Shiki / TanStack Highlight** en `ContenidoMarkdown` con soporte claro/oscuro y botón copiar en 1 clic.
- **Mermaid diferido:** carga *lazy* **solo en web** (cuando el documento incluye un bloque `mermaid`), con fallback legible a código fuente en `desktop/` (GPUI nativo), `mobile/` y ante errores o modo sin conexión.
- **Accesibilidad en atajos:** incluir toggle en `/configuracion` para activar/desactivar los atajos de una sola letra (`J`/`K`, `X`, `E`, `P`, `A`, `L`, `C`, `G`+letra).

## Preguntas abiertas para indagar

- ¿Qué conflictos de atajos concretos existen con el editor Milkdown Crepe (`E`, `C`, `?`, `G`) y qué capacidades nativas de resaltado ofrece la versión actual de `gpui-kit` en `desktop/`?

## Tareas candidatas para Cosmoflow

- [ ] Definir si los enlaces cruzados Tarea ↔ Nota se consultan al vuelo o se persisten en una tabla de índice al guardar
- [ ] Habilitar autocompletado y renderizado de `[[Nota]]` en tareas/comentarios y de `#COSMO-142` / `#id` en notas (con backlinks cruzados y tests de visibilidad)
- [ ] Añadir atajos contextuales (`J`/`K`, `X`, `E`, `P`, `A`, `L`, `C`, `G`+letra), modal de ayuda (`?`) y preferencia para desactivar atajos de una tecla en web
- [ ] Portar los atajos contextuales equivalentes en `desktop/` manteniendo la guía de `desktop/AGENTS.md` al día
- [ ] Añadir resaltado de sintaxis con botón copiar en bloques de código de `ContenidoMarkdown` (temas claro y oscuro)
- [ ] Integrar renderizado lazy de diagramas Mermaid en web con fallback a texto ante errores y soporte de tema claro/oscuro
