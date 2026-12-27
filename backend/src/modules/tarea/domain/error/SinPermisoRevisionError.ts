import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class SinPermisoRevisionError extends BaseError {
	constructor() {
		super(
			"Solo el revisor (o, sin revisor, quien la asignó) aprueba o devuelve una tarea en revisión",
			403,
			{ codigo: CODIGOS_ERROR.SIN_PERMISO_RECURSO },
		);
	}
}
