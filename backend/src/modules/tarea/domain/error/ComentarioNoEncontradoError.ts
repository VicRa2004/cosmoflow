import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class ComentarioNoEncontradoError extends BaseError {
	constructor() {
		super("Comentario no encontrado", 404, {
			codigo: CODIGOS_ERROR.NO_ENCONTRADO,
		});
	}
}
