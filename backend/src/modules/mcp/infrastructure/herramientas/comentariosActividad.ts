import { z } from "zod";
import { consulta, destino, id, type Registrador, resultado } from "./comun";

export function registrarComentariosYActividad(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"comentar_tarea",
		{
			description:
				"Añade un comentario en Markdown a una tarea (o responde en hilo pasando padreId). Para mencionar a alguien: [@Nombre](mencion:<usuarioId>) (ids de listar_miembros); se avisa a los mencionados, al autor del comentario respondido, responsables y creador.",
			inputSchema: {
				id,
				contenido: z.string().min(1).max(10_000),
				padreId: id
					.optional()
					.describe("ID del comentario al que responde (hilo de 1 nivel)"),
			},
		},
		{ rutas: [["POST", "/api/tareas/1/comentarios"]] },
		({ id, contenido, padreId }) =>
			resultado(() =>
				api("POST", `/api/tareas/${id}/comentarios`, {
					contenido,
					...(padreId !== undefined && { padreId }),
				}),
			),
	);

	reg.tool(
		"editar_comentario",
		{
			description: "Edita el contenido Markdown de un comentario propio.",
			inputSchema: {
				id: id.describe("ID de la tarea"),
				comentarioId: id.describe("ID del comentario"),
				contenido: z.string().min(1).max(10_000),
			},
			annotations: { idempotentHint: true },
		},
		{ rutas: [["PUT", "/api/tareas/1/comentarios/1"]] },
		({ id, comentarioId, contenido }) =>
			resultado(() =>
				api("PUT", `/api/tareas/${id}/comentarios/${comentarioId}`, {
					contenido,
				}),
			),
	);

	reg.tool(
		"listar_comentarios",
		{
			description:
				"Comentarios de una tarea, los más antiguos primero (50 por página).",
			inputSchema: {
				id,
				pagina: z.number().int().positive().optional(),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/tareas/1/comentarios"]] },
		({ id, ...args }) =>
			resultado(() =>
				api("GET", `/api/tareas/${id}/comentarios?${consulta(args)}`),
			),
	);

	reg.tool(
		"obtener_estadisticas_tareas",
		{
			description:
				"Recuentos de tareas por estado, prioridad, vencidas y responsable de una organización (sin equipo ni proyecto), un equipo o un proyecto (exactamente uno).",
			inputSchema: destino,
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/tareas/estadisticas"]], soloInterno: true },
		(args) =>
			resultado(() => api("GET", `/api/tareas/estadisticas?${consulta(args)}`)),
	);

	reg.tool(
		"obtener_metricas",
		{
			description:
				"Métricas de entregas, personas, tiempos (ciclo, revisión, % a tiempo), salud y actividad diaria. Sin organizacionId devuelve las personales; sin fechas, las últimas 12 semanas.",
			inputSchema: {
				...destino,
				responsableId: id.optional(),
				desde: z.iso.date().optional().describe("AAAA-MM-DD"),
				hasta: z.iso.date().optional().describe("AAAA-MM-DD"),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/tareas/metricas"]] },
		(args) =>
			resultado(() => api("GET", `/api/tareas/metricas?${consulta(args)}`)),
	);

	reg.tool(
		"obtener_actividad",
		{
			description:
				"Historial reciente (cambios de estado, responsables, fechas, comentarios) de una tarea (tareaId) o de una organización (organizacionId), paginado por cursor con antesDe.",
			inputSchema: {
				tareaId: id
					.optional()
					.describe("Actividad de esta tarea (o organizacionId)"),
				organizacionId: id
					.optional()
					.describe("Actividad de esta organización (o tareaId)"),
				antesDe: id
					.optional()
					.describe("Cursor: id de la última entrada recibida"),
				limite: z.number().int().min(1).max(100).default(30),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/tareas/actividad"]] },
		({ tareaId, organizacionId, antesDe, limite }) =>
			resultado(() => {
				if ((tareaId === undefined) === (organizacionId === undefined)) {
					throw new Error("Indica tareaId o organizacionId (solo uno)");
				}
				if (tareaId !== undefined) {
					return api(
						"GET",
						`/api/tareas/${tareaId}/actividad?${consulta({ antesDe, limite })}`,
					);
				}
				return api(
					"GET",
					`/api/tareas/actividad?${consulta({ organizacionId, antesDe, limite })}`,
				);
			}),
	);
}
