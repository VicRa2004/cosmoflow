import { BaseError } from "./BaseError";
import { CODIGOS_ERROR } from "./codigosError";

/**
 * Concurrencia optimista: la versión esperada por el cliente (`If-Match` o
 * `versionEsperada`) ya no coincide con el estado vigente en la base de datos.
 */
export class ConflictoVersionError extends BaseError {
	constructor(versionEsperada: number, versionActual: number, actual: unknown) {
		super(
			`Conflicto de versión: se esperaba la versión ${versionEsperada}, pero la versión actual es ${versionActual}`,
			409,
			{
				codigo: CODIGOS_ERROR.CONFLICTO_VERSION,
				detalles: { versionEsperada, versionActual, actual },
			},
		);
	}
}
