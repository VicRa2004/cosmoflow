import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class FaltaContenidoError extends BaseError {
	constructor() {
		super("Para quitar el cifrado hay que enviar el contenido", 400, {
			codigo: CODIGOS_ERROR.NOTA_INVALIDA,
		});
	}
}
