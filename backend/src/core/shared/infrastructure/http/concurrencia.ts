import type { Context } from "hono";
import { BaseError } from "../../domain/error/BaseError";
import { CODIGOS_ERROR } from "../../domain/error/codigosError";

const PATRON_ETAG = /^(?:W\/)?"?v?(\d+)"?$/i;

/** Formatea la versión de una entidad como ETag fuerte (`"v3"`). */
export const etagDeVersion = (version: number): string => `"v${version}"`;

/**
 * Extrae una versión positiva de la cabecera `If-Match`.
 * Acepta `"v3"`, `W/"v3"`, `v3` o `3`; `*` equivale a sin restricción.
 */
export function parsearIfMatch(
	cabecera: string | undefined,
): number | undefined {
	if (cabecera === undefined) return undefined;
	const limpio = cabecera.trim();
	if (limpio === "" || limpio === "*") return undefined;
	const coincidencia = PATRON_ETAG.exec(limpio);
	if (!coincidencia) {
		throw new BaseError(
			'Cabecera If-Match inválida (usa formato "v<numero>", por ejemplo "v1")',
			400,
			{ codigo: CODIGOS_ERROR.VALIDACION_FALLIDA },
		);
	}
	const version = Number(coincidencia[1]);
	if (!Number.isSafeInteger(version) || version < 1) {
		throw new BaseError(
			"La versión en If-Match debe ser un entero positivo",
			400,
			{
				codigo: CODIGOS_ERROR.VALIDACION_FALLIDA,
			},
		);
	}
	return version;
}

/**
 * Combina la cabecera `If-Match` y el campo `versionEsperada` del cuerpo.
 * Si llegan ambos con valores distintos responde 400.
 */
export function resolverVersionEsperada(
	c: Context,
	versionEnCuerpo?: number,
): number | undefined {
	const versionCabecera = parsearIfMatch(c.req.header("If-Match"));
	if (
		versionCabecera !== undefined &&
		versionEnCuerpo !== undefined &&
		versionCabecera !== versionEnCuerpo
	) {
		throw new BaseError(
			"La cabecera If-Match y versionEsperada en el cuerpo no coinciden",
			400,
			{
				codigo: CODIGOS_ERROR.VALIDACION_FALLIDA,
				detalles: {
					ifMatch: versionCabecera,
					versionEsperada: versionEnCuerpo,
				},
			},
		);
	}
	return versionCabecera ?? versionEnCuerpo;
}
