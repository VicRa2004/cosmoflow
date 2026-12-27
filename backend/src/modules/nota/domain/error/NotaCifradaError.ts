import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class NotaCifradaError extends BaseError {
	constructor() {
		super(
			"La nota está cifrada: su contenido solo se cambia desde la web, desbloqueándola o quitando el cifrado",
			409,
			{ codigo: CODIGOS_ERROR.NOTA_CIFRADA },
		);
	}
}
