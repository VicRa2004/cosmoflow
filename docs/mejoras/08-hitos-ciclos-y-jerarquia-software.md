# 08 — Hitos, ciclos, jerarquía de tareas y atributos de ingeniería

- **Pilar:** Gestión de proyectos de software
- **Ola sugerida:** 3 (Evolución de producto)
- **Impacto / Esfuerzo:** Alto / Medio
- **Dependencias:** [02 — Concurrencia, errores y API](02-concurrencia-errores-y-api.md) (filtros extensibles en tareas). Potencia directamente a [09 — Ciclo soporte-releases-triaje-chats](09-ciclo-soporte-releases-triaje-y-chats.md).
- **Tareas en Cosmoflow:** `#562`.

## Objetivo y por qué importa

Cosmoflow ya tiene una base excelente para gestionar trabajo diario (estados, `en_revision`, dependencias bloqueantes, Kanban, calendario, línea de tiempo y métricas). Para equipos que construyen software de forma continua —sin caer en la pesadez de Jira— faltan tres estructuras ligeras:

1. **Agrupar entregas en el tiempo** (hitos o ciclos/sprints).
2. **Descomponer iniciativas grandes** en tareas reales asignables a distintas personas o agentes (distintas de una checklist).
3. **Distinguir severidad, tipo y tamaño** de una tarea para priorizar y planificar mejor (incluyendo la skill `planear-semana`).

## Estado actual en Cosmoflow

- `Proyecto` (`backend/prisma/schema.prisma`) solo tiene `fechaInicio`, `fechaFin` y un conjunto plano de tareas. No hay entidad de hitos ni ciclos/sprints.
- `Subtarea` (`backend/prisma/schema.prisma`) es únicamente una checklist ligera (`titulo`, `completada`, `orden`), sin estado propio, responsable, fecha, dependencias ni comentarios.
- `PrioridadTarea` solo contempla `baja | media | alta` (no hay `urgente` / `critica` para incidentes P0).
- `Tarea` no tiene campo opcional de **tipo** (`feature`, `bug`, `mejora`, `deuda_tecnica`, `investigacion`) ni de **estimación** (puntos o talla `XS..XL`).
- `metricas` (`GET /api/tareas/metricas`) mide entregas, tiempos de ciclo, revisión y salud general, pero no puede calcular *burndown* ni velocidad por hito o ciclo.

## Propuesta de mejora

### 1. Hitos (`Milestones`) y/o Ciclos (`Sprints`) opcionales

Definir primero si se implementan ambos o uno flexible; el modelo recomendado más simple es:

- **Hito (`Hito` / Milestone):** entrega orientada a resultado dentro de un `Proyecto` (p. ej. `v0.19 — Webhooks y CLI`).
  - Campos: `id`, `organizacionId`, `proyectoId`, `nombre`, `descripcion`, `fechaObjetivo?`, `estado` (`abierto` | `completado` | `archivado`), `completadoEn?`.
  - Progreso calculado (total vs. completadas, opcionalmente ponderado por estimación).
  - Relación opcional `Tarea.hitoId`.
- **Ciclo (`Ciclo` / Sprint, opcional):** ventana temporal fija (ej. 1–2 semanas) en organización o proyecto.
  - Campos: `id`, `organizacionId`, `proyectoId?`, `nombre`, `fechaInicio`, `fechaFin`, `estado` (`planificado` | `activo` | `cerrado`).
  - **Rollover automático o guiado:** al cerrar un ciclo, ofrecer mover las tareas abiertas al siguiente ciclo o devolverlas al backlog.
- **Métricas enriquecidas:** añadir a `/api/tareas/metricas` vistas por `hitoId`/`cicloId`: *burndown*, velocidad (tareas o puntos completados por ciclo) y *scope creep* (tareas añadidas después de iniciar el ciclo).

### 2. Jerarquía real de tareas (`tareaPadreId` / Épicas)

- Añadir campo opcional `tareaPadreId Int?` (auto-relación `Tarea` → `Tarea`) validando:
  - Mismo ámbito (`organizacionId`, `equipoId`, `proyectoId`).
  - Sin ciclos (reutilizar enfoque de validación de `DependenciaTarea`).
  - Límite razonable de profundidad (ej. 1 o 2 niveles: épica → tarea → subtarea checklist).
- Mantener `Subtarea` tal como está para los pasos internos rápidos de una tarea.
- Mostrar progreso agregado (*"3/5 subtareas de ingeniería completadas"*) en la tarea padre, vistas de lista y `contexto_tarea` (MCP).
- Opcional: no permitir completar una épica si tiene tareas hijas abiertas (o mostrar advertencia con confirmación).

### 3. Prioridad `urgente`, tipo de tarea y estimación ligera

- Ampliar enum `PrioridadTarea` con `urgente` (p. ej. `baja | media | alta | urgente`), revisando ordenación en `/pendientes`, `/tareas`, `frontend/`, `mobile/` y `desktop/`.
- Añadir campos opcionales en `Tarea` (y en filtros de `GET /api/tareas`):
  - `tipo`: `feature | bug | mejora | deuda | investigacion | null`.
  - `estimacion`: entero pequeño o enum talla (`XS | S | M | L | XL`, o puntos `1, 2, 3, 5, 8, 13`).
- Actualizar `planear-semana` y las herramientas MCP (`crear_tarea`, `actualizar_tarea`, `listar_tareas`, `contexto_proyecto`) para usar `prioridad: urgente`, `tipo`, `estimacion`, `hitoId` y `tareaPadreId`.

## Decisiones tomadas (2026-12-27)

- **Solo Hitos en esta fase:** implementar **`Hito`** (`abierto | completado | archivado` + `Tarea.hitoId`) y **posponer Ciclos/Sprints rígidos** hasta validar si el equipo los necesita.
- **Jerarquía de 1 nivel:** `Tarea.tareaPadreId` acotada a 1 nivel (**Épica → Tarea → checklist `Subtarea`**).
- **Atributos de ingeniería:** añadir `urgente` a `PrioridadTarea` (coordinando deserialización tolerante en `mobile/` y `desktop/`), `tipo` como **enum fijo** (`feature | bug | mejora | deuda | investigacion`) y `estimacion` en **tallas (`XS | S | M | L | XL`)**.

## Preguntas abiertas para indagar

- ¿Una épica con tareas hijas debe aparecer en la vista `Pendientes` igual que sus hijas o solo como referencia, y qué ocurre si se mueve una hija a otro contexto?

## Tareas candidatas para Cosmoflow

- [ ] Decidir alcance inicial: solo Hitos vs. Hitos + Ciclos, formato de `estimacion` y si `tipo` es enum o tag especial
- [ ] Añadir `urgente` a `PrioridadTarea` y propagarlo a backend, `schema.gen.ts`, web, `mobile/`, `desktop/` y MCP
- [ ] Añadir campos opcionales `tipo`, `estimacion` y `tareaPadreId` (con validación de ámbito y anti-ciclos) a `Tarea`
- [ ] Crear modelo `Hito` (y opcionalmente `Ciclo`) con CRUD REST, progreso calculado y `rollover` de pendientes al cerrar
- [ ] Extender `GET /api/tareas` y `metricas` con filtros y gráficos por `hitoId` / `cicloId` (burndown y velocidad)
- [ ] Actualizar vistas de Proyecto (`ProyectoPage.tsx`, `desktop/src/organizaciones/`) y `TareaForm` para gestionar hitos, épica/hijas, prioridad `urgente`, tipo y estimación
- [ ] Exponer hitos, épicas y nuevos campos en MCP y actualizar la skill `planear-semana`
