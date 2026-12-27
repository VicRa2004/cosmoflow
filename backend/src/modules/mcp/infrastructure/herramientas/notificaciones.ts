import { z } from "zod";
import { consulta, id, paginacion, type Registrador, resultado } from "./comun";

export function registrarNotificacionesYBusqueda(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"listar_notificaciones",
		{
			description:
				"Notificaciones del usuario dentro de la app, las más recientes primero.",
			inputSchema: {
				soloNoLeidas: z.boolean().optional(),
				pagina: paginacion.pagina,
				limite: z.number().int().min(1).max(50).default(20),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/notificaciones"]] },
		({ soloNoLeidas, ...args }) =>
			resultado(() =>
				api(
					"GET",
					`/api/notificaciones?${consulta({
						...args,
						soloNoLeidas: soloNoLeidas ? "true" : undefined,
					})}`,
				),
			),
	);

	reg.tool(
		"marcar_notificaciones_leidas",
		{
			description: "Marca como leída una notificación o, sin id, todas.",
			inputSchema: { id: id.optional() },
			annotations: { idempotentHint: true },
		},
		{ rutas: [["POST", "/api/notificaciones/leer-todas"]] },
		({ id }) =>
			resultado(() =>
				id
					? api("PUT", `/api/notificaciones/${id}/leer`)
					: api("POST", "/api/notificaciones/leer-todas"),
			),
	);

	reg.tool(
		"buscar_global",
		{
			description:
				"Búsqueda rápida transversal (hasta 5 resultados de cada tipo) en tareas, notas, proyectos, equipos y recordatorios visibles para el usuario.",
			inputSchema: {
				q: z
					.string()
					.trim()
					.min(2)
					.max(100)
					.describe("Texto a buscar (entre 2 y 100 caracteres)"),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/busqueda"]] },
		({ q }) => resultado(() => api("GET", `/api/busqueda?${consulta({ q })}`)),
	);
}
