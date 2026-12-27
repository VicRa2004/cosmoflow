/** Lo que el asistente debe saber de Cosmoflow antes de usar las herramientas. */
const BASE = `Cosmoflow gestiona tareas, notas, recordatorios independientes, proyectos, equipos, tickets de soporte y releases.
- Una tarea o nota es personal salvo que se indique un destino: organizacionId, equipoId o proyectoId (solo uno). Saca los ids con listar_organizaciones, listar_equipos y listar_proyectos; no los inventes.
- Para entender un proyecto o una tarea en una sola llamada usa contexto_proyecto o contexto_tarea. Para explorar notas sin descargar su texto usa listar_indice_notas; buscar_notas acepta proyectoId, carpetaId y tagId. Para búsquedas transversales usa buscar_global.
- listar_tareas y listar_pendientes omiten \`contenido\` por defecto para ahorrar tokens; usa obtener_tarea, contexto_tarea o incluirContenido=true cuando necesites el cuerpo Markdown.
- Para editar texto largo sin reenviarlo entero usa editar_contenido (anexar o reemplazar). En actualizar_tarea usa agregarTagIds/quitarTagIds y agregarResponsableIds/quitarResponsableIds para no sobrescribir los existentes. Para cambios masivos de estado, prioridad o tags usa accion_lote_tareas.
- Para cambiar una subtarea usa marcar_subtarea; si editas la checklist entera, manda cada subtarea existente con su id o se creará de nuevo. En comentarios puedes responder en hilo con padreId o corregir un comentario propio con editar_comentario.
- Los recordatorios son independientes de las tareas: personales (sin organizacionId) o de organización (paraTodos=true o destinatarioIds de listar_miembros).
- Responsables y menciones usan ids de listar_miembros. Las fechas van como AAAA-MM-DD.
- En tickets de soporte, responder_ticket con interno=false envía una respuesta PÚBLICA visible para el cliente; usa interno=true para notas internas del equipo y confirma antes de responder públicamente.
- En releases, usa subir_artefacto_release solo para archivos pequeños/medianos y enlace_para_subir_artefacto para binarios grandes (.apk, .aab, .exe, .AppImage).
- Para enseñar pendientes, una tarea o una nota usa mostrar_pendientes, mostrar_tarea o mostrar_nota.
- Las respuestas son JSON de la API; un error explica qué corregir. Solo se registran las herramientas permitidas por los alcances del token.
- Borrar tareas/notas manda a la papelera (se puede restaurar); eliminar_release, eliminar_artefacto_release y mover_tarea no tienen vuelta atrás: confírmalo con el usuario antes.`;

/** Añadidos para clientes con limitaciones propias, por su `clientInfo.name`. */
const POR_CLIENTE: [RegExp, string][] = [
	[
		/chatgpt|openai/i,
		"- Si una herramienta de escritura no está disponible, puede que el plan de ChatGPT del usuario solo permita lectura: díselo en lugar de reintentar.",
	],
];

export function instrucciones(cliente?: string): string {
	const extra = POR_CLIENTE.filter(
		([patron]) => cliente && patron.test(cliente),
	).map(([, texto]) => texto);
	return [BASE, ...extra].join("\n");
}
