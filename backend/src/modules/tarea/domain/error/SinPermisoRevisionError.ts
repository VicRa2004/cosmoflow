import { BaseError } from "@/core/shared/domain/error/BaseError";

export class SinPermisoRevisionError extends BaseError {
	constructor() {
		super(
			"Solo el revisor (o, sin revisor, quien la asignó) aprueba o devuelve una tarea en revisión",
			403,
		);
	}
}
