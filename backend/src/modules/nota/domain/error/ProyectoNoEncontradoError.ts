import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

/** El proyecto no existe o quien pide no es miembro (RN-90). */
export class ProyectoNoEncontradoError extends BaseError {
	constructor() {
		super("Proyecto no encontrado", 404, {
			codigo: CODIGOS_ERROR.NO_ENCONTRADO,
		});
	}
}
