import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import {
	CODIGOS_ERROR,
	type CodigoError,
} from "../../domain/error/codigosError";
import { contexto } from "../contexto";

/** Código por defecto cuando un error heredado no especifica `codigo`. */
export function codigoPorEstado(status: number): CodigoError {
	switch (status) {
		case 400:
		case 422:
			return CODIGOS_ERROR.VALIDACION_FALLIDA;
		case 401:
			return CODIGOS_ERROR.NO_AUTENTICADO;
		case 403:
			return CODIGOS_ERROR.SIN_PERMISO_RECURSO;
		case 404:
			return CODIGOS_ERROR.NO_ENCONTRADO;
		case 409:
			return CODIGOS_ERROR.CONFLICTO;
		case 413:
			return CODIGOS_ERROR.ARCHIVO_DEMASIADO_GRANDE;
		case 429:
			return CODIGOS_ERROR.LIMITE_EXCEDIDO;
		default:
			return status >= 500
				? CODIGOS_ERROR.ERROR_INTERNO
				: CODIGOS_ERROR.VALIDACION_FALLIDA;
	}
}

export interface PayloadError {
	error: string;
	codigo?: string;
	detalles?: Record<string, unknown>;
}

/** Construye una respuesta JSON de error homogénea con `error`, `codigo`, `detalles?` y `requestId?`. */
export function responderError(
	c: Context,
	status: ContentfulStatusCode,
	{ error, codigo, detalles }: PayloadError,
): Response {
	const requestId =
		(c.get("requestId") as string | undefined) ?? contexto.actual().requestId;
	return c.json(
		{
			error,
			codigo: codigo ?? codigoPorEstado(status),
			...(detalles !== undefined && { detalles }),
			...(requestId !== undefined && { requestId }),
		},
		status,
	);
}
