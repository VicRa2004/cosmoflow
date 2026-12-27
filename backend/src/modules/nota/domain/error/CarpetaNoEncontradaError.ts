import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class CarpetaNoEncontradaError extends BaseError {
	constructor() {
		super("Carpeta no encontrada", 404, {
			codigo: CODIGOS_ERROR.NO_ENCONTRADO,
		});
	}
}
