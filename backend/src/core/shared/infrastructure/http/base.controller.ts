import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import z, { ZodError } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { BaseError } from "../../domain/error/BaseError";
import { CODIGOS_ERROR } from "../../domain/error/codigosError";
import { responderError } from "./respuestaError";

/** Violaciones de unicidad (P2002) y de clave foránea (P2003) → 409 Conflict. */
const CONFLICT_CODES = new Set(["P2002", "P2003"]);

/**
 * Controlador base para Hono.
 * Proporciona métodos de utilidad para estandarizar las respuestas de éxito y error.
 */
export abstract class BaseController {
	/**
	 * Maneja y formatea los errores capturados en la aplicación.
	 * @param {unknown} error - El error capturado (puede ser ZodError, BaseError o genérico).
	 * @param {Context} c - Contexto de Hono.
	 * @returns {Response} Objeto Response estándar listo para ser retornado por Hono.
	 */
	protected handleError(error: unknown, c: Context): Response {
		if (error instanceof ZodError) {
			return responderError(c, 400, {
				error: "Error de validación",
				codigo: CODIGOS_ERROR.VALIDACION_FALLIDA,
				detalles: z.treeifyError(error) as unknown as Record<string, unknown>,
			});
		}

		if (error instanceof BaseError) {
			return responderError(c, error.code as ContentfulStatusCode, {
				error: error.message,
				codigo: error.codigo,
				detalles: error.detalles,
			});
		}

		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			CONFLICT_CODES.has(error.code)
		) {
			return responderError(c, 409, {
				error: "Conflicto con datos existentes",
				codigo: CODIGOS_ERROR.CONFLICTO,
			});
		}

		// Lo inesperado sube al `onError` global: log con request id y 500 genérico.
		throw error;
	}

	/**
	 * Retorna una respuesta de éxito HTTP 200.
	 */
	protected ok(c: Context, data: unknown): Response {
		return c.json(data, 200);
	}

	/**
	 * Retorna una respuesta de creación exitosa HTTP 201.
	 */
	protected created(c: Context, data: unknown): Response {
		return c.json(data, 201);
	}

	/**
	 * Ejecuta un bloque de código asíncrono de forma segura, capturando cualquier error
	 * y delegándolo a `handleError`.
	 * @param {Context} c - Contexto de Hono.
	 * @param {() => Promise<Response>} handler - Función que contiene la lógica del controlador.
	 * @returns {Promise<Response>} La respuesta exitosa o el error formateado.
	 */
	protected async executeSafely(
		c: Context,
		handler: () => Promise<Response>,
	): Promise<Response> {
		try {
			return await handler();
		} catch (error) {
			return this.handleError(error, c);
		}
	}
}
