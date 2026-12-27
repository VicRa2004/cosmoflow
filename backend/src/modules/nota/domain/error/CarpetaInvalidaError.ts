import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

/** Carpeta de otro ámbito, inexistente o que crearía un ciclo. */
export class CarpetaInvalidaError extends BaseError {
	constructor(mensaje = "La carpeta no existe") {
		super(mensaje, 400, { codigo: CODIGOS_ERROR.CARPETA_INVALIDA });
	}
}
