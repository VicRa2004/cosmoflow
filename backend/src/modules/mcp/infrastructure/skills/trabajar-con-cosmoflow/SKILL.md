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

## Enseñar en lugar de listar

Si el cliente pinta vistas, prefiere:

- `mostrar_pendientes`: lista de pendientes de 10 en 10, con completar y detalle.
- `mostrar_tarea`: ficha de una tarea (dónde, responsables, fechas, checklist).
- `mostrar_nota`: ficha de una nota.

Para razonar sobre los datos sin enseñarlos, usa `listar_pendientes`, `obtener_tarea` y `obtener_nota`.

## Editar sin perder nada

- Una subtarea se cambia con `marcar_subtarea`. Si mandas la checklist entera en `actualizar_tarea`, incluye cada subtarea existente con su `id` o se borrará y se creará de nuevo.
- `tagIds` y `responsableIds` **reemplazan** la lista: manda también los que ya tenía.
- Borrar manda a la papelera (`restaurar_tarea`, `restaurar_nota`).
- `mover_tarea` no tiene vuelta atrás: confírmalo con el usuario antes.

## Adjuntar archivos

- `subir_adjunto` lleva el contenido dentro de la llamada (`texto` o `contenidoBase64`): úsalo solo con archivos pequeños (unos cientos de KB) cuyo contenido tengas.
- Si el archivo es grande o el usuario lo adjuntó en el chat (el cliente no te pasa sus bytes), no lo reescribas: usa `enlace_para_adjuntar`, dale el enlace para que lo suba desde la web y compruébalo luego con `listar_adjuntos`.

## Errores

Las respuestas son JSON de la API. Un error explica qué corregir (permiso, campo inválido, tarea bloqueada por otra): léelo y corrige en lugar de reintentar igual.
