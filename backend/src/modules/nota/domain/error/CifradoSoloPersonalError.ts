import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class CifradoSoloPersonalError extends BaseError {
	constructor() {
		super("Solo se pueden cifrar las notas personales", 400, {
			codigo: CODIGOS_ERROR.NOTA_INVALIDA,
		});
	}
}
