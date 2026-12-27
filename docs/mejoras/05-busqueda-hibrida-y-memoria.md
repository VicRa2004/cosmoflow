# 05 — Búsqueda híbrida y memoria semántica

- **Pilar:** AX + DX
- **Ola sugerida:** 2 (Diferenciadores clave)
- **Impacto / Esfuerzo:** Alto / Medio (Fase 1) · Medio-Alto (Fase 2)
- **Dependencias:** [01 — Paridad MCP y contexto](01-mcp-paridad-y-contexto.md) (herramienta `buscar_global` en MCP) y [03 — Gobernanza y seguridad](03-gobernanza-y-seguridad-agentes.md) (alcance `busqueda:leer`).
- **Tareas en Cosmoflow:** `#565` (coordinado con `#355` y `#427`).

## Objetivo y por qué importa

A medida que un equipo acumula cientos de tareas, comentarios, notas técnicas, ADRs y tickets, la búsqueda exacta por subcadena deja de ser suficiente. Si un desarrollador o un agente busca `"fallo auth jwt"` y la nota dice `"error en autenticación con JWT"`, hoy recibe **0 resultados**.

Mejorar la búsqueda convierte el historial de Cosmoflow en verdadera **memoria técnica del proyecto** tanto desde la paleta `Ctrl+K` como desde agentes vía MCP.

## Estado actual en Cosmoflow

- `backend/src/modules/busqueda/infrastructure/repository/PrismaBusquedaRepository.ts` usa `contains` con `mode: "insensitive"` (`ILIKE`) apoyado en índices GIN de `pg_trgm`.
- Solo devuelve hasta **5 resultados por entidad** y no acepta filtros por `proyectoId`, `organizacionId`, `tipo` ni paginación.
- Solo busca en `tarea` (título/contenido), `nota` (título/contenido), `proyecto` (nombre), `equipo` (nombre) y `recordatorio` (título/descripción).
- **No indexa** `comentario_tarea`, `subtarea`, `ticket`, `ticket_mensaje` ni `release`.
- No ordena por relevancia (usa `id DESC`, `updatedAt DESC` o `nombre ASC`).
- No tiene alcance propio en `backend/src/modules/auth/domain/alcances.ts` ni herramienta en el servidor MCP.
- Las notas personales cifradas (`Nota.sobre`, ADR [0008](../decisions/0008-notas-cifradas.md)) tienen `contenido` vacío en servidor y **nunca** deben entrar a índices de texto ni de embeddings.

## Propuesta de mejora

### Fase 1 — Full-Text Search nativo en PostgreSQL (sin dependencias nuevas)

- **Combinar `tsvector` + `ts_rank` con `pg_trgm`:**
  - Añadir columnas/índices generados `tsvector` (o índices expresionales GIN) combinando configuración `spanish` (y opcionalmente `simple`/`english` para términos técnicos como `jwt`, `oauth`, `prisma`, `useState`).
  - Usar `websearch_to_tsquery` para soportar frases exactas, exclusiones (`-`) y múltiples términos, con fallback o suma de similitud `pg_trgm` para tolerancia a errores tipográficos.
  - Ordenar resultados por relevancia combinada (dando mayor peso al título que al cuerpo y a lo actualizado recientemente).
- **Ampliar cobertura de entidades:**
  - Incluir `comentario_tarea` (asociado a su tarea visible), `subtarea`, `ticket` + `ticket_mensaje` (respetando la barrera de `AccesoTickets`: clientes nunca ven notas internas) y `release` (versión, título, notas).
  - Respetar estrictamente la visibilidad existente (`tareaVisiblePara`, reglas de notas de proyecto, `tipo: "interno"` de ADR [0009](../decisions/0009-clientes-de-soporte.md)) y mantener el e2e de visibilidad actualizado.
- **Ampliar la API `GET /api/busqueda`:**
  - Parámetros: `q`, `tipos` (lista: `tareas,notas,comentarios,proyectos,equipos,recordatorios,tickets,releases`), `organizacionId`, `proyectoId`, `limite` (ej. hasta 20 por tipo), `pagina` o paginación por cursor.
  - Devolver **snippets / fragmentos destacados** (con `ts_headline`) para que tanto la UI como los agentes sepan por qué coincidió el resultado sin descargar el documento entero.
- **Integración con UI y MCP:**
  - Mejorar `PaletaComandos` (`Ctrl+K`) en web y `desktop/src/paleta.rs` con chips de filtro rápido y snippets.
  - Exponer filtros y snippets en la herramienta MCP `buscar_global`.

### Fase 2 (opcional) — Búsqueda semántica con `pgvector`

Solo si la Fase 1 se queda corta para consultas conceptuales de agentes:

- Evaluar activar la extensión `pgvector` en PostgreSQL (considerando el impacto en la imagen de Postgres usada en Dokploy y en CI).
- Generar embeddings de forma asíncrona mediante un subscriber de `eventos-outbox` (solo para contenido en claro; excluir siempre notas cifradas y respetar permisos al consultar).
- Guardar chunks de `nota`, `tarea`, `comentario_tarea` y `ticket` con su `organizacionId` y `proyectoId` para prefiltrar permisos antes de la búsqueda vectorial.
- Herramienta MCP `buscar_contexto(consulta, proyectoId?)` combinando *Reciprocal Rank Fusion* (RRF) entre FTS (`tsvector`) y similitud vectorial.
- Hacerla completamente opcional mediante variables de entorno (proveedor de embeddings configurable o desactivado por defecto) para no exigir claves externas ni romper el despliegue autocontenido ([ADR 0004](../decisions/0004-un-solo-contenedor-dokploy.md)).

## Decisiones tomadas (2026-12-27)

- **Alcance en Ola 2 — solo Fase 1:** implementar Full-Text Search nativo en PostgreSQL (`tsvector` combinando `spanish` + `simple` + `unaccent` y ranking con `pg_trgm`) y **posponer `pgvector`** hasta validar con uso real si hace falta búsqueda vectorial.
- **Snippets bajo demanda:** devolver `ts_headline` únicamente cuando se solicite `?snippets=true` (usado en MCP `buscar_global` y vistas que lo necesiten, sin penalizar el tecleo en `Ctrl+K`).
- **Cuidado con permisos en SQL crudo (`$queryRaw`):** replicar estrictamente `tareaVisiblePara`, visibilidad de notas de proyecto, exclusión de notas cifradas, `tipo: "interno"` (ADR 0009) y exclusión de notas internas de tickets, cubriéndolo en tests e2e.

## Preguntas abiertas para indagar

- ¿Conviene crear una página dedicada `/buscar` en web (además de la paleta `Ctrl+K`) para explorar muchos resultados con filtros?
- ¿Qué estrategia de privacidad/retención aplica si un proyecto o tarea se mueve a la papelera (excluir de inmediato del índice al filtrar `deleted_at IS NULL`)?

## Tareas candidatas para Cosmoflow

- [ ] Evaluar soporte de `unaccent` + `spanish`/`simple` en la versión de PostgreSQL de desarrollo, CI y Dokploy
- [ ] Crear migración con columnas/índices `tsvector` GIN para `tarea`, `nota`, `comentario_tarea`, `subtarea`, `ticket` y `release`
- [ ] Actualizar `PrismaBusquedaRepository` con ranking combinado (`ts_rank` + `pg_trgm`), filtros (`organizacionId`, `proyectoId`, `tipos`), límite ampliado y snippets (`ts_headline`)
- [ ] Verificar con tests e2e que las nuevas entidades respetan la visibilidad (incluyendo notas cifradas vacías, miembros `cliente` y notas internas de tickets)
- [ ] Actualizar `frontend/` (`PaletaComandos`) y `desktop/src/paleta.rs` para mostrar snippets y filtros por tipo
- [ ] Actualizar herramienta MCP `buscar_global` para aprovechar filtros y snippets
- [ ] *(Opcional / Fase 2)* Diseñar ADR para `pgvector` opcional, worker de embeddings vía `eventos-outbox` y herramienta MCP `buscar_contexto`
