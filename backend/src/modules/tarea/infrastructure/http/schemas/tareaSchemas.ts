import { z } from "@hono/zod-openapi";
import { colorAcentoSchema } from "@/core/shared/infrastructure/http/openapi";
import {
	ESTADOS_TAREA,
	type EstadoTarea,
	ORDENES_TAREA,
	PRIORIDADES_TAREA,
	type PrioridadTarea,
	RECURRENCIAS_TAREA,
} from "../../../domain/Tarea";

const dia = z.iso
	.date("Fecha inválida (formato AAAA-MM-DD)")
	.nullable()
	.openapi({ example: "2026-11-15" });

const subtareaEntradaSchema = z.object({
	/** Al actualizar, la subtarea que se edita; sin él se busca por título o se crea. */
	id: z.number().int().positive().optional(),
	titulo: z
		.string()
		.trim()
		.min(1, "El título de la subtarea es obligatorio")
		.max(255, "Máximo 255 caracteres"),
	completada: z.boolean().optional(),
});

const campos = {
	titulo: z
		.string()
		.trim()
		.min(1, "El título es obligatorio")
		.max(255, "Máximo 255 caracteres"),
	contenido: z.string().max(100_000, "Contenido demasiado largo").optional(),
	estado: z.enum(ESTADOS_TAREA).optional(),
	prioridad: z.enum(PRIORIDADES_TAREA).optional(),
	fechaInicio: dia.optional(),
	fechaVencimiento: dia.optional(),
	color: colorAcentoSchema.optional(),
	isFijada: z.boolean().optional(),
	tagIds: z.array(z.number().int().positive()).max(50).optional(),
	/** Solo en las compartidas (RN-44). */
	responsableIds: z.array(z.number().int().positive()).max(50).optional(),
	/** Solo en las de equipo o proyecto: quien valida la revisión; `null`, quien la asignó. */
	revisorId: z.number().int().positive().nullable().optional(),
	/** Tareas del mismo sitio de las que depende (#229); reemplaza el conjunto, `[]` lo vacía. */
	dependeDeIds: z.array(z.number().int().positive()).max(50).optional(),
	/** Obsoleto: usar `dependeDeIds`. Sin `dependeDeIds`, sustituye el conjunto por esta (si cambia). */
	dependeDeId: z
		.number()
		.int()
		.positive()
		.nullable()
		.optional()
		.openapi({ deprecated: true }),
	/** Recurrencia (#57); `null` la desactiva. */
	recurrencia: z.enum(RECURRENCIAS_TAREA).nullable().optional(),
	/** Checklist de subtareas en orden (#57). */
	subtareas: z.array(subtareaEntradaSchema).max(100).optional(),
};

const id = z.number().int().positive();
const unSoloDestino = {
	message:
		"Una tarea es de la organización, de un equipo o de un proyecto: solo uno",
	path: ["proyectoId"],
};
const sinDosDestinos = (v: {
	organizacionId?: unknown;
	equipoId?: unknown;
	proyectoId?: unknown;
}) =>
	[v.organizacionId, v.equipoId, v.proyectoId].filter((d) => d !== undefined)
		.length <= 1;

/** Sin destino, personal; `organizacionId` solo, de la organización. */
export const crearTareaSchema = z
	.object({
		...campos,
		organizacionId: id.optional(),
		equipoId: id.optional(),
		proyectoId: id.optional(),
	})
	.refine(sinDosDestinos, unSoloDestino);

export const actualizarTareaSchema = z.object(campos).partial().extend({
	/** Concurrencia optimista: si se indica (o mediante `If-Match`) y no coincide, responde 409. */
	versionEsperada: z.number().int().positive().optional(),
});

/** RN-45: de personal a la organización, a un equipo o a un proyecto. */
export const moverTareaSchema = z.union([
	z.object({ organizacionId: id }).strict(),
	z.object({ equipoId: id }).strict(),
	z.object({ proyectoId: id }).strict(),
]);

export const tareaIdSchema = z.object({
	id: z
		.string()
		.regex(/^\d+$/, "El ID debe ser un número válido")
		.transform(Number),
});

const numero = z.string().regex(/^\d+$/).transform(Number);
const diaObligatorio = z.iso.date("Fecha inválida (formato AAAA-MM-DD)");
const fechaHora = z.iso
	.datetime({ offset: true })
	.transform((iso) => new Date(iso))
	.openapi({ example: "2026-12-27T10:00:00.000Z" });
const booleano = z.enum(["true", "false"]).transform((v) => v === "true");

const listaEstadosSchema = z
	.string()
	.openapi({
		example: "pendiente,en_progreso",
		description: `Uno o varios estados separados por coma (${ESTADOS_TAREA.join(", ")})`,
	})
	.refine(
		(texto) => {
			const partes = texto.split(",").map((v) => v.trim());
			return (
				partes.length > 0 &&
				partes.every((p) => (ESTADOS_TAREA as readonly string[]).includes(p))
			);
		},
		`Estado inválido (valores permitidos: ${ESTADOS_TAREA.join(", ")})`,
	)
	.transform(
		(texto) =>
			[...new Set(texto.split(",").map((v) => v.trim()))] as EstadoTarea[],
	);

const listaPrioridadesSchema = z
	.string()
	.openapi({
		example: "alta,media",
		description: `Una o varias prioridades separadas por coma (${PRIORIDADES_TAREA.join(", ")})`,
	})
	.refine(
		(texto) => {
			const partes = texto.split(",").map((v) => v.trim());
			return (
				partes.length > 0 &&
				partes.every((p) =>
					(PRIORIDADES_TAREA as readonly string[]).includes(p),
				)
			);
		},
		`Prioridad inválida (valores permitidos: ${PRIORIDADES_TAREA.join(", ")})`,
	)
	.transform(
		(texto) =>
			[...new Set(texto.split(",").map((v) => v.trim()))] as PrioridadTarea[],
	);

const listaTagIdsSchema = z
	.string()
	.openapi({
		example: "1,2",
		description:
			"Uno o varios IDs de tags separados por coma (operan como intersección AND)",
	})
	.refine((texto) => {
		const partes = texto.split(",").map((v) => v.trim());
		return (
			partes.length > 0 && partes.every((p) => /^\d+$/.test(p) && Number(p) > 0)
		);
	}, "tagId debe ser uno o varios enteros positivos separados por coma")
	.transform((texto) => [
		...new Set(texto.split(",").map((v) => Number(v.trim()))),
	]);

export const paginacionSchema = z.object({
	pagina: numero.optional().default(1),
	limite: numero.optional().default(10),
});

/** `sinRevision=true` deja fuera las «En revisión» (esperan a otro). */
export const pendientesSchema = paginacionSchema
	.extend({
		sinRevision: z
			.literal("true")
			.transform(() => true)
			.optional(),
		/** Todo lo que ve (organizaciones, equipos, proyectos), no solo lo suyo. */
		todas: z
			.literal("true")
			.transform(() => true)
			.optional(),
		venceDesde: diaObligatorio.optional(),
		venceHasta: diaObligatorio.optional(),
		sinFecha: z
			.literal("true")
			.transform(() => true)
			.optional(),
		tipo: z.enum(["personal", "organizacion", "equipo", "proyecto"]).optional(),
		organizacionId: numero.optional(),
		equipoId: numero.optional(),
		proyectoId: numero.optional(),
		prioridad: z.enum(PRIORIDADES_TAREA).optional(),
		estado: z.enum(["pendiente", "en_progreso"]).optional(),
		tagId: numero.optional(),
		incluirContenido: booleano.optional(),
	})
	.refine(sinDosDestinos, unSoloDestino)
	.refine((v) => !(v.sinFecha && (v.venceDesde || v.venceHasta)), {
		message: "`sinFecha` no se puede combinar con `venceDesde` o `venceHasta`",
		path: ["sinFecha"],
	})
	.refine(
		(v) => !v.venceDesde || !v.venceHasta || v.venceDesde <= v.venceHasta,
		{
			message: "`venceHasta` debe ser igual o posterior a `venceDesde`",
			path: ["venceHasta"],
		},
	);

/**
 * Sin destino, las personales; `organizacionId` solo, las de la organización;
 * `asignadas=true`, en las que se es responsable; `asignadasPorMi=true`, las que
 * se asignaron a otros; `porRevisar=true`, las «En revisión» de las que se es revisor.
 * Las tres vistas se pueden combinar con `organizacionId`, `equipoId` o `proyectoId`.
 */
export const obtenerTareasSchema = paginacionSchema
	.extend({
		busqueda: z.string().trim().min(1).max(128).optional(),
		estado: listaEstadosSchema.optional(),
		prioridad: listaPrioridadesSchema.optional(),
		fijada: z
			.literal("true")
			.transform(() => true)
			.optional(),
		tagId: listaTagIdsSchema.optional(),
		responsableId: numero.optional(),
		bloqueada: booleano.optional(),
		sinAsignar: z
			.literal("true")
			.transform(() => true)
			.optional(),
		venceDesde: diaObligatorio.optional(),
		venceHasta: diaObligatorio.optional(),
		actualizadaDesde: fechaHora.optional(),
		incluirContenido: booleano.optional(),
		organizacionId: numero.optional(),
		equipoId: numero.optional(),
		proyectoId: numero.optional(),
		asignadas: z
			.literal("true")
			.transform(() => true)
			.optional(),
		asignadasPorMi: z
			.literal("true")
			.transform(() => true)
			.optional(),
		porRevisar: z
			.literal("true")
			.transform(() => true)
			.optional(),
		orden: z.enum(ORDENES_TAREA).optional(),
	})
	.refine(sinDosDestinos, unSoloDestino)
	.refine(
		(v) =>
			[v.asignadas, v.asignadasPorMi, v.porRevisar].filter(
				(d) => d !== undefined,
			).length <= 1,
		{
			message:
				"`asignadas`, `asignadasPorMi` y `porRevisar` no se combinan entre sí",
			path: ["asignadas"],
		},
	)
	.refine(
		(v) => !v.venceDesde || !v.venceHasta || v.venceDesde <= v.venceHasta,
		{
			message: "`venceHasta` debe ser igual o posterior a `venceDesde`",
			path: ["venceHasta"],
		},
	);

/** Rango del calendario, ambos días incluidos. */
export const calendarioTareasSchema = z
	.object({
		desde: diaObligatorio.openapi({ example: "2026-11-01" }),
		hasta: diaObligatorio.openapi({ example: "2026-11-30" }),
	})
	.refine((v) => v.desde <= v.hasta, {
		message: "`hasta` debe ser igual o posterior a `desde`",
		path: ["hasta"],
	});

/** Una organización (sin equipo ni proyecto), un equipo o un proyecto. */
export const estadisticasTareasSchema = z
	.object({
		organizacionId: numero.optional(),
		equipoId: numero.optional(),
		proyectoId: numero.optional(),
	})
	.refine(sinDosDestinos, unSoloDestino)
	.refine(
		(v) => v.organizacionId ?? v.equipoId ?? v.proyectoId,
		"Indica organizacionId, equipoId o proyectoId",
	);

const idsLote = z.array(id).min(1, "Selecciona al menos una tarea").max(100);

export const accionLoteTareasSchema = z.discriminatedUnion("accion", [
	z.object({
		ids: idsLote,
		accion: z.literal("estado"),
		estado: z.enum(ESTADOS_TAREA),
	}),
	z.object({
		ids: idsLote,
		accion: z.literal("prioridad"),
		prioridad: z.enum(PRIORIDADES_TAREA),
	}),
	z.object({
		ids: idsLote,
		accion: z.literal("agregar_tag"),
		tagId: id,
	}),
	z.object({
		ids: idsLote,
		accion: z.literal("quitar_tag"),
		tagId: id,
	}),
]);

export const eliminarLoteTareasSchema = z.object({
	ids: idsLote,
});

// ── Respuestas (sólo documentación OpenAPI) ──────────────────────────────────

export const tareaDtoSchema = z
	.object({
		id: z.number().int().openapi({ example: 1 }),
		titulo: z.string().openapi({ example: "Preparar la demo" }),
		contenido: z.string().openapi({ example: "- [ ] Diapositivas" }),
		estado: z.enum(ESTADOS_TAREA),
		prioridad: z.enum(PRIORIDADES_TAREA),
		fechaInicio: dia,
		fechaVencimiento: dia,
		color: colorAcentoSchema,
		isFijada: z.boolean(),
		tagIds: z.array(z.number().int()),
		organizacionId: z.number().int().nullable(),
		equipoId: z.number().int().nullable(),
		proyectoId: z.number().int().nullable(),
		responsableIds: z.array(z.number().int()),
		/** Responsable → quien lo asignó; sin entrada en las asignaciones antiguas. */
		asignadoPor: z.record(z.string(), z.number().int()),
		/** Obsoleto: la primera de `dependeDeIds`. */
		dependeDeId: z.number().int().nullable().openapi({ deprecated: true }),
		dependeDeIds: z.array(z.number().int()),
		/** Las de `dependeDeIds` con su título y estado. */
		dependencias: z.array(
			z.object({
				id: z.number().int(),
				titulo: z.string(),
				estado: z.enum(ESTADOS_TAREA),
			}),
		),
		/** Tareas de equipo o proyecto: el revisor elegido; `null`, quien la asignó. */
		revisorId: z.number().int().nullable(),
		/** Quienes aprueban o devuelven la tarea en revisión. */
		revisorIds: z.array(z.number().int()),
		recurrencia: z.enum(RECURRENCIAS_TAREA).nullable(),
		subtareas: z.array(
			z.object({
				id: z.number().int(),
				titulo: z.string(),
				completada: z.boolean(),
			}),
		),
		/** Alguna dependencia sin completar ni cancelar: no se puede empezar ni completar. */
		bloqueada: z.boolean(),
		/** Versión optimista: se incrementa en cada actualización. */
		version: z.number().int().positive().openapi({ example: 1 }),
	})
	.openapi("TareaDto");

export const tareaPaginaSchema = z.object({
	datos: z.array(tareaDtoSchema),
	pagina: z.number().int().openapi({ example: 1 }),
	totalElementos: z.number().int().openapi({ example: 10 }),
	totalPaginas: z.number().int().openapi({ example: 1 }),
});

const conteo = z.number().int().openapi({ example: 3 });

export const estadisticasTareasDtoSchema = z
	.object({
		total: conteo,
		porEstado: z.object({
			pendiente: conteo,
			en_progreso: conteo,
			en_revision: conteo,
			completada: conteo,
			cancelada: conteo,
		}),
		abiertasPorPrioridad: z.object({
			baja: conteo,
			media: conteo,
			alta: conteo,
		}),
		vencidas: conteo,
		porResponsable: z.array(
			z.object({
				usuarioId: z.number().int(),
				abiertas: conteo,
				completadas: conteo,
			}),
		),
	})
	.openapi("EstadisticasTareasDto");

export const resultadoLoteTareasSchema = z
	.object({
		afectadas: z.number().int().openapi({ example: 3 }),
	})
	.openapi("ResultadoLoteTareasDto");
