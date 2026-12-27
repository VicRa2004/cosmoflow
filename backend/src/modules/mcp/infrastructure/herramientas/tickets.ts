import { z } from "zod";
import {
	ESTADOS_TICKET,
	PRIORIDADES_TICKET,
	TIPOS_TICKET,
} from "@/modules/ticket";
import { consulta, id, paginacion, type Registrador, resultado } from "./comun";

export function registrarTickets(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"listar_tickets",
		{
			description:
				"Lista tickets de soporte de una organización (los más recientes primero). Soporta filtros por proyecto, estado, prioridad, tipo, asignado, cliente, búsqueda o número.",
			inputSchema: {
				organizacionId: id,
				proyectoId: id.optional(),
				estado: z.enum(ESTADOS_TICKET).optional(),
				prioridad: z.enum(PRIORIDADES_TICKET).optional(),
				tipo: z.enum(TIPOS_TICKET).optional(),
				asignadoAId: id.optional(),
				clienteId: id.optional(),
				sinAsignar: z.boolean().optional(),
				busqueda: z.string().min(1).max(128).optional(),
				numero: id.optional(),
				...paginacion,
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/organizaciones/1/tickets"]] },
		({ organizacionId, sinAsignar, ...args }) =>
			resultado(() =>
				api(
					"GET",
					`/api/organizaciones/${organizacionId}/tickets?${consulta({
						...args,
						sinAsignar: sinAsignar ? "true" : undefined,
					})}`,
				),
			),
	);

	reg.tool(
		"obtener_ticket",
		{
			description:
				"Obtiene el detalle de un ticket de soporte, sus mensajes, historial y tareas vinculadas (según los permisos del usuario).",
			inputSchema: {
				organizacionId: id,
				id: id.describe("ID del ticket"),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/organizaciones/1/tickets/1"]] },
		({ organizacionId, id }) =>
			resultado(() =>
				api("GET", `/api/organizaciones/${organizacionId}/tickets/${id}`),
			),
	);

	if (reg.contexto.soloCliente) {
		reg.tool(
			"responder_ticket",
			{
				description: "Envía una respuesta en uno de tus tickets de soporte.",
				inputSchema: {
					organizacionId: id,
					id: id.describe("ID del ticket"),
					contenido: z.string().min(1).max(100_000),
				},
			},
			{ rutas: [["POST", "/api/organizaciones/1/tickets/1/mensajes"]] },
			({ organizacionId, id, contenido }) =>
				resultado(() =>
					api(
						"POST",
						`/api/organizaciones/${organizacionId}/tickets/${id}/mensajes`,
						{ contenido, interno: false },
					),
				),
		);
	} else {
		reg.tool(
			"responder_ticket",
			{
				description:
					"Publica un mensaje o nota interna en un ticket de soporte. ATENCIÓN: `interno=false` (valor por defecto) envía una respuesta PÚBLICA visible para el cliente y mueve el estado a esperando_cliente; `interno=true` crea una NOTA INTERNA privada del equipo que el cliente nunca ve. Usa `interno=true` para notas técnicas o borradores, y confirma antes de responder públicamente al cliente.",
				inputSchema: {
					organizacionId: id,
					id: id.describe("ID del ticket"),
					contenido: z.string().min(1).max(100_000),
					interno: z
						.boolean()
						.default(false)
						.describe(
							"true = nota interna privada del equipo (oculta al cliente); false = respuesta pública visible para el cliente",
						),
				},
			},
			{ rutas: [["POST", "/api/organizaciones/1/tickets/1/mensajes"]] },
			({ organizacionId, id, contenido, interno }) =>
				resultado(() =>
					api(
						"POST",
						`/api/organizaciones/${organizacionId}/tickets/${id}/mensajes`,
						{ contenido, interno },
					),
				),
		);
	}

	reg.tool(
		"actualizar_ticket",
		{
			description:
				"Actualiza estado, prioridad, categoría o miembro asignado de un ticket de soporte (solo equipo con permiso tickets:gestionar).",
			inputSchema: {
				organizacionId: id,
				id: id.describe("ID del ticket"),
				estado: z.enum(ESTADOS_TICKET).optional(),
				prioridad: z.enum(PRIORIDADES_TICKET).optional(),
				categoriaId: id.nullable().optional(),
				asignadoAId: id
					.nullable()
					.optional()
					.describe("ID de miembro interno; null quita la asignación"),
			},
			annotations: { idempotentHint: true },
		},
		{
			rutas: [["PUT", "/api/organizaciones/1/tickets/1"]],
			soloInterno: true,
		},
		({ organizacionId, id, ...cambios }) =>
			resultado(() =>
				api(
					"PUT",
					`/api/organizaciones/${organizacionId}/tickets/${id}`,
					cambios,
				),
			),
	);

	reg.tool(
		"convertir_ticket_a_tarea",
		{
			description:
				"Convierte un ticket de soporte en una tarea y la vincula automáticamente. Si el ticket ya tiene proyecto, crea la tarea ahí; si no, indica proyectoId, equipoId o enOrganizacion=true.",
			inputSchema: {
				organizacionId: id,
				id: id.describe("ID del ticket"),
				proyectoId: id.optional(),
				equipoId: id.optional(),
				enOrganizacion: z
					.boolean()
					.optional()
					.describe(
						"true para crear la tarea directamente en la organización (sin equipo ni proyecto)",
					),
			},
		},
		{
			rutas: [["POST", "/api/organizaciones/1/tickets/1/tareas/convertir"]],
			soloInterno: true,
		},
		({ organizacionId, id, proyectoId, equipoId, enOrganizacion }) =>
			resultado(() =>
				api(
					"POST",
					`/api/organizaciones/${organizacionId}/tickets/${id}/tareas/convertir`,
					{
						...(proyectoId !== undefined && { proyectoId }),
						...(equipoId !== undefined && { equipoId }),
						...(enOrganizacion && { organizacionId }),
					},
				),
			),
	);

	reg.tool(
		"vincular_tarea_ticket",
		{
			description:
				"Vincula una tarea existente de la organización con un ticket de soporte (solo equipo).",
			inputSchema: {
				organizacionId: id,
				id: id.describe("ID del ticket"),
				tareaId: id.describe("ID de la tarea existente"),
			},
			annotations: { idempotentHint: true },
		},
		{
			rutas: [["POST", "/api/organizaciones/1/tickets/1/tareas"]],
			soloInterno: true,
		},
		({ organizacionId, id, tareaId }) =>
			resultado(() =>
				api(
					"POST",
					`/api/organizaciones/${organizacionId}/tickets/${id}/tareas`,
					{ tareaId },
				),
			),
	);

	reg.tool(
		"desvincular_tarea_ticket",
		{
			description:
				"Desvincula una tarea de un ticket de soporte sin borrar la tarea (solo equipo).",
			inputSchema: {
				organizacionId: id,
				id: id.describe("ID del ticket"),
				tareaId: id.describe("ID de la tarea vinculada"),
			},
			annotations: { idempotentHint: true },
		},
		{
			rutas: [["DELETE", "/api/organizaciones/1/tickets/1/tareas/1"]],
			soloInterno: true,
		},
		({ organizacionId, id, tareaId }) =>
			resultado(() =>
				api(
					"DELETE",
					`/api/organizaciones/${organizacionId}/tickets/${id}/tareas/${tareaId}`,
				),
			),
	);
}
