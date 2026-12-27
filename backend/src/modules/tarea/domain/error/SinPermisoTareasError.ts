import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class SinPermisoTareasError extends BaseError {
	constructor() {
		super(
			"En un equipo con líder solo él y sus delegados crean, asignan y eliminan tareas",
			403,
			{ codigo: CODIGOS_ERROR.SIN_PERMISO_RECURSO },
		);
	}
}
