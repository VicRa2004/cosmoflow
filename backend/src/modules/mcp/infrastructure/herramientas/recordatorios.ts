import { z } from "zod";
import { ESTADOS_RECORDATORIO, TIPOS_REPETICION } from "@/modules/recordatorio";
import { consulta, id, paginacion, type Registrador, resultado } from "./comun";

const camposRecordatorio = {
	descripcion: z.string().max(5_000).optional(),
	paraTodos: z
		.boolean()
		.optional()
		.describe(
			"Solo en organización: true avisa a todos los miembros; false usa destinatarioIds",
		),
	destinatarioIds: z
		.array(id)
		.max(200)
		.optional()
		.describe("Ids de miembros de listar_miembros cuando paraTodos=false"),
	zonaHoraria: z
		.string()
		.min(1)
		.max(64)
		.optional()
		.describe("Zona IANA, p. ej. America/Mexico_City"),
	fechaInicio: z.iso.date().describe("AAAA-MM-DD"),
	horaLocal: z
		.string()
		.regex(/^([01]\d|2[0-3]):[0-5]\d$/)
		.describe("HH:mm en 24h"),
	tipoRepeticion: z.enum(TIPOS_REPETICION).optional(),
	intervalo: z.number().int().min(1).max(365).optional(),
	diasSemana: z
		.array(z.number().int().min(1).max(7))
		.max(7)
		.optional()
		.describe("1=lunes .. 7=domingo para tipoRepeticion=semanal"),
	fechaFin: z.iso.date().nullable().optional(),
	maxRepeticiones: z.number().int().min(1).max(10_000).nullable().optional(),
};

export function registrarRecordatorios(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"listar_recordatorios",
		{
			description:
				"Lista los recordatorios visibles para el usuario (personales y de organización), con filtros opcionales de ámbito, organización y estado.",
			inputSchema: {
				...paginacion,
				ambito: z.enum(["personal", "organizacion"]).optional(),
				organizacionId: id.optional(),
				estado: z.enum(ESTADOS_RECORDATORIO).optional(),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/recordatorios"]] },
		(args) =>
			resultado(() => api("GET", `/api/recordatorios?${consulta(args)}`)),
	);

	reg.tool(
		"crear_recordatorio",
		{
			description:
				"Crea un recordatorio independiente (personal si no se pasa organizacionId, o de organización para toda la organización o miembros concretos).",
			inputSchema: {
				titulo: z.string().min(1).max(255),
				organizacionId: id.nullable().optional(),
				...camposRecordatorio,
			},
		},
		{ rutas: [["POST", "/api/recordatorios"]] },
		(args) => resultado(() => api("POST", "/api/recordatorios", args)),
	);

	reg.tool(
		"actualizar_recordatorio",
		{
			description:
				"Edita un recordatorio existente (en organización solo puede el creador o un administrador).",
			inputSchema: {
				id,
				titulo: z.string().min(1).max(255).optional(),
				...camposRecordatorio,
				fechaInicio: camposRecordatorio.fechaInicio.optional(),
				horaLocal: camposRecordatorio.horaLocal.optional(),
			},
			annotations: { idempotentHint: true },
		},
		{ rutas: [["PUT", "/api/recordatorios/1"]] },
		({ id, ...cambios }) =>
			resultado(() => api("PUT", `/api/recordatorios/${id}`, cambios)),
	);

	reg.tool(
		"pausar_recordatorio",
		{
			description:
				"Pausa un recordatorio activo para que deje de enviar avisos hasta reactivarlo.",
			inputSchema: { id },
			annotations: { idempotentHint: true },
		},
		{ rutas: [["POST", "/api/recordatorios/1/pausar"]] },
		({ id }) => resultado(() => api("POST", `/api/recordatorios/${id}/pausar`)),
	);

	reg.tool(
		"activar_recordatorio",
		{
			description:
				"Reactiva un recordatorio pausado o terminado (calcula su siguiente ocurrencia futura).",
			inputSchema: { id },
			annotations: { idempotentHint: true },
		},
		{ rutas: [["POST", "/api/recordatorios/1/activar"]] },
		({ id }) =>
			resultado(() => api("POST", `/api/recordatorios/${id}/activar`)),
	);

	reg.tool(
		"eliminar_recordatorio",
		{
			description:
				"Envía un recordatorio a la papelera (en organización solo el creador o un administrador).",
			inputSchema: { id },
			annotations: { destructiveHint: true },
		},
		{ rutas: [["DELETE", "/api/recordatorios/1"]] },
		({ id }) => resultado(() => api("DELETE", `/api/recordatorios/${id}`)),
	);
}
