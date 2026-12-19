import { z } from "@hono/zod-openapi";

const fechaNacimientoSchema = z.iso
	.date("Fecha de nacimiento inválida (formato AAAA-MM-DD)")
	.nullable();

export const actualizarPerfilSchema = z.object({
	fechaNacimiento: fechaNacimientoSchema,
});

export const perfilPropioDtoSchema = z
	.object({
		fechaNacimiento: z.iso.date().nullable().openapi({ example: "1995-04-12" }),
	})
	.openapi("PerfilPropioDto");
