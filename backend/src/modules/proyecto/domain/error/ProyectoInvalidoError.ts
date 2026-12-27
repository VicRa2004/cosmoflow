import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

/** Viola una regla del proyecto (RN-31, 32). */
export class ProyectoInvalidoError extends BaseError {
	constructor(mensaje: string) {
		super(mensaje, 400, { codigo: CODIGOS_ERROR.PROYECTO_INVALIDO });
	}
}
