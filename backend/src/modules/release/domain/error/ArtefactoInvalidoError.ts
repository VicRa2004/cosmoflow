import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class ArtefactoInvalidoError extends BaseError {
	constructor(message: string) {
		super(message, 400, { codigo: CODIGOS_ERROR.ARTEFACTO_INVALIDO });
	}
}
