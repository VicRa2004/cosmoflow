import { z } from "zod";
import type { Registrador } from "./comun";

const pedir = (text: string) => ({
	messages: [
		{ role: "user" as const, content: { type: "text" as const, text } },
	],
});

/** Plantillas de conversación: solo dicen qué herramientas usar, los datos los traen ellas. */
export function registrarPrompts(reg: Registrador): void {
	const { servidor } = reg;

	servidor.registerPrompt(
		"resumen_del_dia",
		{
			title: "Resumen del día",
			description: "Qué tengo hoy: vencidas, para hoy, en progreso y avisos.",
		},
		() =>
			pedir(
				"Hazme un resumen de mi día en Cosmoflow. Usa listar_pendientes y listar_notificaciones (solo no leídas). Agrupa en: vencidas, vencen hoy, en progreso y avisos sin leer. Sé breve y termina con las 3 cosas que harías primero.",
			),
	);

	servidor.registerPrompt(
		"planear_semana",
		{
			title: "Planear la semana",
			description:
				"Reparte las tareas pendientes en los próximos 7 días y propone fechas.",
		},
		() =>
			pedir(
				"Ayúdame a planear la semana. Usa listar_pendientes y listar_tareas_por_fechas desde hoy hasta dentro de 7 días. Propón qué hacer cada día según prioridad y vencimiento, señala lo que no cabe y pregúntame antes de cambiar fechas con actualizar_tarea o prioridades/tags con accion_lote_tareas.",
			),
	);

	servidor.registerPrompt(
		"standup_equipo",
		{
			title: "Standup del equipo",
			description:
				"Qué hizo, qué hará y qué bloquea a cada miembro de un equipo.",
			argsSchema: z.object({
				equipo: z.string().describe("Nombre o id del equipo"),
			}),
		},
		({ equipo }) =>
			pedir(
				`Prepara el standup del equipo «${equipo}» de Cosmoflow. Si no es un id, búscalo con listar_organizaciones y listar_equipos. Luego usa listar_tareas con su equipoId (completadas, en progreso y pendientes) y agrupa por responsable: qué terminó, en qué está y qué tiene bloqueado o vencido.`,
			),
	);
}
