import { z } from "@hono/zod-openapi";
import { TIPOS_REPETICION } from "../../../domain/calcularOcurrencia";
import { ESTADOS_RECORDATORIO } from "../../../domain/Recordatorio";

const fechaIso = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe tener formato AAAA-MM-DD")
	.openapi({ example: "2026-12-01" });

const horaLocal = z
	.string()
	.regex(/^([01]\d|2[0-3]):[0-5]\d$/, "La hora debe tener formato HH:mm")
	.openapi({ example: "09:00" });

const idPositivo = z.number().int().positive();

const camposComunes = {
	titulo: z
		.string()
		.trim()
		.min(1, "El título es obligatorio")
		.max(255, "Máximo 255 caracteres")
		.openapi({ example: "Pagar factura de internet" }),
	descripcion: z
		.string()
		.max(5_000, "Máximo 5000 caracteres")
		.optional()
		.openapi({ example: "Revisar cargo automático en la cuenta" }),
	paraTodos: z.boolean().optional(),
	destinatarioIds: z.array(idPositivo).max(200).optional(),
	zonaHoraria: z
		.string()
		.trim()
		.min(1)
		.max(64)
		.optional()
		.openapi({ example: "America/Mexico_City" }),
	fechaInicio: fechaIso,
	horaLocal,
	tipoRepeticion: z.enum(TIPOS_REPETICION).optional(),
	intervalo: z.number().int().min(1).max(365).optional(),
	diasSemana: z.array(z.number().int().min(1).max(7)).max(7).optional(),
	fechaFin: fechaIso.nullable().optional(),
	maxRepeticiones: z.number().int().min(1).max(10_000).nullable().optional(),
};

export const crearRecordatorioSchema = z
	.object({
		...camposComunes,
		organizacionId: idPositivo.nullable().optional(),
	})
	.openapi("CrearRecordatorio");

export const actualizarRecordatorioSchema = z
	.object(camposComunes)
	.partial()
	.openapi("ActualizarRecordatorio");

export const recordatorioIdSchema = z.object({
	id: z
		.string()
		.regex(/^\d+$/, "El ID debe ser un número válido")
		.transform(Number),
});

const numero = z.string().regex(/^\d+$/).transform(Number);

export const obtenerRecordatoriosSchema = z.object({
	pagina: numero.optional().default(1),
	limite: numero
		.refine((n) => n >= 1 && n <= 100, "Límite entre 1 y 100")
		.optional()
		.default(20),
	ambito: z.enum(["personal", "organizacion"]).optional(),
	organizacionId: numero.optional(),
	estado: z.enum(ESTADOS_RECORDATORIO).optional(),
});

export const papeleraRecordatoriosSchema = obtenerRecordatoriosSchema.pick({
	pagina: true,
	limite: true,
});

export const personaRecordatorioSchema = z.object({
	id: z.number().int(),
	nombre: z.string(),
});

export const recordatorioDtoSchema = z
	.object({
		id: z.number().int().openapi({ example: 1 }),
		usuarioId: z.number().int().openapi({ example: 1 }),
		creadorNombre: z.string().openapi({ example: "Ana" }),
		organizacionId: z.number().int().nullable(),
		organizacionNombre: z.string().nullable(),
		titulo: z.string().openapi({ example: "Pagar factura de internet" }),
		descripcion: z.string(),
		estado: z.enum(ESTADOS_RECORDATORIO),
		paraTodos: z.boolean(),
		destinatarioIds: z.array(z.number().int()),
		destinatarios: z.array(personaRecordatorioSchema),
		zonaHoraria: z.string().openapi({ example: "America/Mexico_City" }),
		fechaInicio: z.string().openapi({ example: "2026-12-01" }),
		horaLocal: z.string().openapi({ example: "09:00" }),
		tipoRepeticion: z.enum(TIPOS_REPETICION),
		intervalo: z.number().int(),
		diasSemana: z.array(z.number().int()),
		fechaFin: z.string().nullable(),
		maxRepeticiones: z.number().int().nullable(),
		proximaOcurrencia: z.iso.datetime().nullable(),
		ultimoEnvioEn: z.iso.datetime().nullable(),
		ocurrenciasEnviadas: z.number().int(),
		puedeEditar: z.boolean(),
		createdAt: z.iso.datetime(),
		updatedAt: z.iso.datetime().nullable(),
	})
	.openapi("RecordatorioDto");

export const recordatorioPaginaSchema = z.object({
	datos: z.array(recordatorioDtoSchema),
	pagina: z.number().int().openapi({ example: 1 }),
	totalElementos: z.number().int().openapi({ example: 1 }),
	totalPaginas: z.number().int().openapi({ example: 1 }),
});
