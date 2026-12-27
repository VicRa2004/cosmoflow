import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class ProyectoNoEncontradoError extends BaseError {
	constructor() {
		super("Proyecto no encontrado", 404, {
			codigo: CODIGOS_ERROR.NO_ENCONTRADO,
		});
	}
}
