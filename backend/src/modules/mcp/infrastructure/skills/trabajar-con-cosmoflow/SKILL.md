---

name: trabajar-con-cosmoflow
description: Cómo usar las herramientas de Cosmoflow (tareas, notas, proyectos y equipos) sin inventar ids ni romper datos. Úsala antes de crear, mover o editar tareas o notas de Cosmoflow, o cuando el usuario pida ver sus pendientes.
---

# Trabajar con Cosmoflow

## Dónde vive cada cosa

- Una tarea o nota es **personal** salvo que lleve un destino: `organizacionId`, `equipoId` o `proyectoId` (solo uno).
- Los ids salen de `listar_organizaciones` → `listar_equipos` / `listar_proyectos`. Nunca los inventes.
- Responsables y menciones usan los `usuarioId` de `listar_miembros` (solo en tareas compartidas).
- Fechas como `AAAA-MM-DD`; `null` quita la fecha.

## Contexto y ahorro de tokens

- Usa `contexto_proyecto` para obtener en una sola llamada resumen, miembros, tags, índice de notas, tareas activas compactas, estadísticas y último release.
- Usa `contexto_tarea` para obtener en una sola llamada la tarea completa, detalles resueltos, adjuntos, comentarios recientes y actividad.
- `listar_tareas` y `listar_pendientes` omiten `contenido` por defecto; pasa `incluirContenido: true` solo si realmente necesitas leer los cuerpos en el listado.
- Para explorar notas sin descargar su Markdown usa `listar_indice_notas` (personal o con `proyectoId`). `buscar_notas` también filtra por `proyectoId`, `carpetaId` y `tagId`. Para búsquedas transversales usa `buscar_global`.

## Enseñar en lugar de listar

Si el cliente pinta vistas, prefiere:

- `mostrar_pendientes`: lista de pendientes de 10 en 10, con completar y detalle.
- `mostrar_tarea`: ficha de una tarea (dónde, responsables, fechas, checklist).
- `mostrar_nota`: ficha de una nota.

Para razonar sobre los datos sin enseñarlos, usa `listar_pendientes`, `contexto_tarea`, `obtener_tarea` y `obtener_nota`.

## Editar sin perder nada

- Para añadir o sustituir un fragmento en una tarea o nota larga sin reenviarla entera, usa `editar_contenido` (`modo: "anexar"` o `modo: "reemplazar"`).
- Para añadir o quitar tags o responsables en una tarea sin sobrescribir los existentes, usa `agregarTagIds` / `quitarTagIds` y `agregarResponsableIds` / `quitarResponsableIds` en `actualizar_tarea` (`tagIds` y `responsableIds` reemplazan la lista completa).
- Para cambios masivos de estado, prioridad o tags en varias tareas usa `accion_lote_tareas`.
- Una subtarea se cambia con `marcar_subtarea`. Si mandas la checklist entera en `actualizar_tarea`, incluye cada subtarea existente con su `id` o se borrará y se creará de nuevo.
- En comentarios puedes responder en hilo con `padreId` en `comentar_tarea` o editar un comentario propio con `editar_comentario`.
- Borrar tareas o notas manda a la papelera (`restaurar_tarea`, `restaurar_nota`).
- `mover_tarea`, `eliminar_release` y `eliminar_artefacto_release` no tienen vuelta atrás: confírmalo con el usuario antes.

## Tickets de soporte y releases

- En `responder_ticket`, `interno: false` publica una respuesta **visible para el cliente**; usa `interno: true` para notas privadas del equipo y confirma antes de responder públicamente.
- Para gestionar versiones usa `listar_releases`, `crear_release` y `actualizar_release`. Sube archivos pequeños con `subir_artefacto_release` y binarios grandes (`.apk`, `.aab`, `.exe`, `.AppImage`) indicando el flujo de `enlace_para_subir_artefacto`.

## Adjuntar archivos

- `subir_adjunto` lleva el contenido dentro de la llamada (`texto` o `contenidoBase64`): úsalo solo con archivos pequeños (unos cientos de KB) cuyo contenido tengas.
- Si el archivo es grande o el usuario lo adjuntó en el chat (el cliente no te pasa sus bytes), no lo reescribas: usa `enlace_para_adjuntar`, dale el enlace para que lo suba desde la web y compruébalo luego con `listar_adjuntos`.

## Errores

Las respuestas son JSON de la API. Un error explica qué corregir (permiso, campo inválido, tarea bloqueada por otra): léelo y corrige en lugar de reintentar igual.
