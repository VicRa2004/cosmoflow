import { z } from "@hono/zod-openapi";
import {
	CODIGOS_ERROR,
	type CodigoError,
} from "../../domain/error/codigosError";

const CODIGOS_LISTA = Object.values(CODIGOS_ERROR) as [
	CodigoError,
	...CodigoError[],
];

const errorResponseSchema = z
	.object({
		error: z.string().openapi({ example: "Mensaje descriptivo del error" }),
		codigo: z.enum(CODIGOS_LISTA).openapi({
			example: CODIGOS_ERROR.VALIDACION_FALLIDA,
			description: "Código de error estable para clientes programáticos",
		}),
		detalles: z.record(z.string(), z.unknown()).optional().openapi({
			description:
				"Información estructurada adicional (errores de validación Zod, dependencias bloqueantes o estado actual en 409 CONFLICTO_VERSION)",
		}),
		requestId: z.string().optional().openapi({
			description: "Id de la petición para trazabilidad y soporte",
		}),
	})
	.openapi("ErrorResponse");

/** Cabecera opcional `Idempotency-Key` para altas/operaciones repetibles sin duplicar. */
export const idempotencyKeyHeaderSchema = z.object({
	"Idempotency-Key": z.string().max(100).optional().openapi({
		description:
			"Clave única por usuario para reintentar la petición sin duplicar el alta (vigente 7 días)",
		example: "req-2026-12-27-001",
	}),
});

/** Cabecera opcional `If-Match` para control de concurrencia optimista. */
export const ifMatchHeaderSchema = z.object({
	"If-Match": z.string().optional().openapi({
		description:
			'ETag de la versión esperada para concurrencia optimista (p. ej. "v3"). Si no coincide responde 409 CONFLICTO_VERSION con el estado actual.',
		example: '"v1"',
	}),
});

/** Respuesta JSON documentada con su schema Zod. */
export const jsonResponse = (schema: z.ZodType, description: string) => ({
	description,
	content: { "application/json": { schema } },
});

export const errorResponse = (description: string) =>
	jsonResponse(errorResponseSchema, description);

/** Respuestas de error comunes a las rutas con `authMiddleware` + `requierePermiso`. */
export const protectedErrorResponses = (permiso: string) => ({
	401: errorResponse("No autenticado"),
	403: errorResponse(`Permiso denegado (requiere ${permiso})`),
});

/** Color de acento opcional (#rrggbb) para destacar un elemento; `null` lo quita. */
export const colorAcentoSchema = z
	.string()
	.regex(/^#[0-9a-fA-F]{6}$/, "El color debe ser hexadecimal (#rrggbb)")
	.nullable()
	.openapi({ example: "#f59e0b" });
