import { z } from "@hono/zod-openapi";
import {
	ESTADOS_RELEASE,
	PLATAFORMAS_ARTEFACTO,
} from "../../../domain/Release";

const idParam = z
	.string()
	.regex(/^\d+$/, "El ID debe ser un número válido")
	.transform(Number);

const estadoRelease = z.enum(ESTADOS_RELEASE).openapi("EstadoRelease");
const plataformaArtefacto = z
	.enum(PLATAFORMAS_ARTEFACTO)
	.openapi("PlataformaArtefacto");

const version = z
	.string()
	.trim()
	.min(1, "La versión es obligatoria")
	.max(64, "Máximo 64 caracteres")
	.regex(
		/^[A-Za-z0-9._+-]+$/,
		"La versión solo admite letras, números, puntos, guiones y +",
	);

const titulo = z.string().trim().max(150, "Máximo 150 caracteres");
const notas = z.string().max(20_000, "Máximo 20 000 caracteres");

export const proyectoScopeParamSchema = z.object({
	organizacionId: idParam,
	proyectoId: idParam,
});

export const releaseParamsSchema = proyectoScopeParamSchema.extend({
	id: idParam,
});

export const artefactoParamsSchema = releaseParamsSchema.extend({
	artefactoId: idParam,
});

export const obtenerReleasesQuerySchema = z.object({
	estado: estadoRelease.optional(),
});

export const crearReleaseSchema = z.object({
	version,
	titulo: titulo.optional().default(""),
	notas: notas.optional().default(""),
	estado: estadoRelease.optional().default("borrador"),
});

export const actualizarReleaseSchema = z.object({
	version: version.optional(),
	titulo: titulo.optional(),
	notas: notas.optional(),
	estado: estadoRelease.optional(),
});

export const subirArtefactoQuerySchema = z.object({
	plataforma: plataformaArtefacto.optional(),
});

const autorReleaseDtoSchema = z.object({
	id: z.number().int(),
	nombre: z.string(),
});

export const artefactoReleaseDtoSchema = z
	.object({
		id: z.number().int(),
		releaseId: z.number().int(),
		nombre: z.string(),
		tipo: z.string(),
		plataforma: plataformaArtefacto,
		bytes: z.number().int(),
		sha256: z.string(),
		url: z.string(),
		subidoPor: autorReleaseDtoSchema.nullable(),
		createdAt: z.string(),
	})
	.openapi("ArtefactoReleaseDto");

export const releaseDtoSchema = z
	.object({
		id: z.number().int(),
		organizacionId: z.number().int(),
		proyectoId: z.number().int(),
		version: z.string(),
		titulo: z.string(),
		notas: z.string(),
		estado: estadoRelease,
		publicadoEn: z.string().nullable(),
		createdAt: z.string(),
		updatedAt: z.string().nullable(),
		creadoPor: autorReleaseDtoSchema.nullable(),
		artefactos: z.array(artefactoReleaseDtoSchema),
	})
	.openapi("ReleaseDto");
