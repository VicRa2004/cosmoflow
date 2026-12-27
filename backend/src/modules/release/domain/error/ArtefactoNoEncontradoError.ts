import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class ArtefactoNoEncontradoError extends BaseError {
	constructor() {
		super("Artefacto no encontrado", 404, {
			codigo: CODIGOS_ERROR.NO_ENCONTRADO,
		});
	}
}
