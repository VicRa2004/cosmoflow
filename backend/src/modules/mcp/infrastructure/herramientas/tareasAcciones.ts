import { z } from "zod";
import { ESTADOS_TAREA, PRIORIDADES_TAREA } from "@/modules/tarea";
import { consulta, destino, id, type Registrador, resultado } from "./comun";

export function registrarAccionesTareas(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"completar_tarea",
		{
			description:
				"Marca una tarea como completada. En las de equipo o proyecto pasa a «en revisión» salvo que lo haga su revisor (revisorIds), que es quien la aprueba.",
			inputSchema: { id },
			annotations: { idempotentHint: true },
		},
		{ rutas: [["PUT", "/api/tareas/1"]] },
		({ id }) =>
			resultado(() =>
				api("PUT", `/api/tareas/${id}`, { estado: "completada" }),
			),
	);

	reg.tool(
		"mover_tarea",
		{
			description:
				"Mueve una tarea personal a una organización, un equipo o un proyecto (exactamente uno). No tiene vuelta atrás.",
			inputSchema: { id, ...destino },
		},
		{ rutas: [["POST", "/api/tareas/1/mover"]] },
		({ id, ...destinos }) =>
			resultado(() => api("POST", `/api/tareas/${id}/mover`, destinos)),
	);

	reg.tool(
		"marcar_subtarea",
		{
			description:
				"Marca o desmarca una subtarea (ids de obtener_tarea) sin tocar las demás.",
			inputSchema: { id, subtareaId: id, completada: z.boolean() },
			annotations: { idempotentHint: true },
		},
		{ rutas: [["PUT", "/api/tareas/1"]] },
		({ id, subtareaId, completada }) =>
			resultado(async () => {
				const tarea = (await api("GET", `/api/tareas/${id}`)) as {
					subtareas: { id: number; titulo: string; completada: boolean }[];
				};
				if (!tarea.subtareas.some((s) => s.id === subtareaId)) {
					throw new Error(`La tarea ${id} no tiene la subtarea ${subtareaId}`);
				}
				return api("PUT", `/api/tareas/${id}`, {
					subtareas: tarea.subtareas.map((s) =>
						s.id === subtareaId ? { ...s, completada } : s,
					),
				});
			}),
	);

	reg.tool(
		"eliminar_tarea",
		{
			description:
				"Mueve una tarea a la papelera; se puede restaurar con restaurar_tarea.",
			inputSchema: { id },
			annotations: { destructiveHint: true },
		},
		{ rutas: [["DELETE", "/api/tareas/1"]] },
		({ id }) => resultado(() => api("DELETE", `/api/tareas/${id}`)),
	);

	reg.tool(
		"restaurar_tarea",
		{
			description: "Saca una tarea de la papelera.",
			inputSchema: { id },
			annotations: { idempotentHint: true },
		},
		{ rutas: [["POST", "/api/tareas/papelera/1/restaurar"]] },
		({ id }) =>
			resultado(() => api("POST", `/api/tareas/papelera/${id}/restaurar`)),
	);

	reg.tool(
		"listar_tareas_por_fechas",
		{
			description:
				"Tareas visibles con inicio o vencimiento entre dos días (ambos incluidos), como el calendario.",
			inputSchema: {
				desde: z.iso.date().describe("AAAA-MM-DD"),
				hasta: z.iso.date().describe("AAAA-MM-DD"),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/tareas/calendario"]] },
		(args) =>
			resultado(() => api("GET", `/api/tareas/calendario?${consulta(args)}`)),
	);

	reg.tool(
		"accion_lote_tareas",
		{
			description:
				"Aplica una misma acción en lote sobre hasta 100 tareas: cambiar estado, cambiar prioridad, agregar_tag o quitar_tag.",
			inputSchema: {
				ids: z.array(id).min(1).max(100),
				accion: z.enum(["estado", "prioridad", "agregar_tag", "quitar_tag"]),
				estado: z
					.enum(ESTADOS_TAREA)
					.optional()
					.describe("Obligatorio cuando accion='estado'"),
				prioridad: z
					.enum(PRIORIDADES_TAREA)
					.optional()
					.describe("Obligatorio cuando accion='prioridad'"),
				tagId: id
					.optional()
					.describe("Obligatorio cuando accion='agregar_tag' o 'quitar_tag'"),
			},
			annotations: { idempotentHint: true },
		},
		{ rutas: [["POST", "/api/tareas/lote"]] },
		({ ids, accion, estado, prioridad, tagId }) =>
			resultado(() => {
				if (accion === "estado") {
					if (!estado) throw new Error("Indica `estado` para accion='estado'");
					return api("POST", "/api/tareas/lote", { ids, accion, estado });
				}
				if (accion === "prioridad") {
					if (!prioridad) {
						throw new Error("Indica `prioridad` para accion='prioridad'");
					}
					return api("POST", "/api/tareas/lote", { ids, accion, prioridad });
				}
				if (!tagId) {
					throw new Error(`Indica \`tagId\` para accion='${accion}'`);
				}
				return api("POST", "/api/tareas/lote", { ids, accion, tagId });
			}),
	);
}
