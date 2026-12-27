import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class PlantillaNoEncontradaError extends BaseError {
	constructor() {
		super("Plantilla no encontrada", 404, {
			codigo: CODIGOS_ERROR.NO_ENCONTRADO,
		});
	}
}
