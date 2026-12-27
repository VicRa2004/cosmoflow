import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

/**
 * Error lanzado cuando un usuario no posee el permiso requerido.
 */
export class AccesoDenegadoError extends BaseError {
	constructor(recurso: string, accion: string) {
		super(
			`Acceso denegado: no tienes permiso para la acción "${accion}" sobre el recurso "${recurso}"`,
			403,
			{
				codigo: CODIGOS_ERROR.SIN_PERMISO,
				detalles: { recurso, accion },
			},
		);
	}
}
