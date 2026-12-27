import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class SinPermisoTicketError extends BaseError {
	constructor() {
		super("No tienes permiso para hacer esto con los tickets", 403, {
			codigo: CODIGOS_ERROR.SIN_PERMISO_RECURSO,
		});
	}
}
