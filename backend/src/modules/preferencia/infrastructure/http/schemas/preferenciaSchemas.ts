import { z } from "@hono/zod-openapi";
import {
	COLORES_MARKDOWN,
	ESCALAS,
	FUENTES_MARKDOWN,
	INTERLINEADOS,
	MAX_PROYECTOS_FIJADOS,
	ORDENES_NOTAS,
} from "../../../domain/PreferenciasInterfaz";

export const preferenciasInterfazSchema = z
	.object({
		tamanoInterfaz: z.enum(ESCALAS),
		markdownFuente: z.enum(FUENTES_MARKDOWN),
		markdownTamano: z.enum(ESCALAS),
		markdownInterlineado: z.enum(INTERLINEADOS),
		markdownColor: z.enum(COLORES_MARKDOWN),
		pendientesNotas: z.boolean(),
		pendientesOrganizaciones: z.number().int().min(1).max(50).nullable(),
		ordenNotas: z.enum(ORDENES_NOTAS),
		proyectosFijados: z.record(
			z.string().regex(/^\d+$/),
			z.array(z.number().int().positive()).max(MAX_PROYECTOS_FIJADOS),
		),
		decoracionNavidena: z.boolean(),
	})
	.openapi("PreferenciasInterfaz");

/** Solo las que cambian; una clave desconocida es un error. */
export const actualizarPreferenciasInterfazSchema = preferenciasInterfazSchema
	.partial()
	.strict();
