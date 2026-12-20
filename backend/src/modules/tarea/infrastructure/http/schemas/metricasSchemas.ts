import { z } from "@hono/zod-openapi";

const numero = z.string().regex(/^\d+$/).transform(Number);
const dia = z.iso.date("Fecha inválida (formato AAAA-MM-DD)");

/** Sin `organizacionId`, «Mis métricas». Sin fechas, las últimas 12 semanas. */
export const metricasTareasSchema = z
	.object({
		organizacionId: numero.optional(),
		equipoId: numero.optional(),
		proyectoId: numero.optional(),
		responsableId: numero.optional(),
		desde: dia.optional().openapi({ example: "2026-09-01" }),
		hasta: dia.optional().openapi({ example: "2026-11-30" }),
	})
	.refine(
		(v) =>
			v.organizacionId !== undefined ||
			(v.equipoId ?? v.proyectoId ?? v.responsableId) === undefined,
		"equipoId, proyectoId y responsableId requieren organizacionId",
	)
	.refine((v) => !v.desde || !v.hasta || v.desde <= v.hasta, {
		message: "`hasta` debe ser igual o posterior a `desde`",
		path: ["hasta"],
	});

const conteo = z.number().int().openapi({ example: 3 });
const horas = z.number().nullable().openapi({ example: 26.5 });

export const metricasTareasDtoSchema = z
	.object({
		entregas: z.object({
			porSemana: z.array(z.object({ semana: z.string(), completadas: conteo })),
			porProyecto: z.array(
				z.object({
					proyectoId: z.number().int().nullable(),
					completadas: conteo,
					cicloHoras: horas,
				}),
			),
			porOrganizacion: z.array(
				z.object({
					organizacionId: z.number().int().nullable(),
					completadas: conteo,
				}),
			),
		}),
		personas: z.array(
			z.object({
				usuarioId: z.number().int(),
				completadas: conteo,
				abiertas: conteo,
				cicloHoras: horas,
			}),
		),
		tiempos: z.object({
			cicloHoras: horas,
			revisionHoras: horas,
			aTiempo: z.number().nullable().openapi({ example: 0.8 }),
			conVencimiento: conteo,
		}),
		salud: z.object({
			abiertas: conteo,
			vencidas: conteo,
			bloqueadas: conteo,
			sinResponsable: conteo,
			estancadas: conteo,
		}),
		actividad: z.array(z.object({ dia: z.string(), completadas: conteo })),
	})
	.openapi("MetricasTareasDto");
