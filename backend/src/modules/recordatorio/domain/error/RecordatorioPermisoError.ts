import { BaseError } from "@/core/shared/domain/error/BaseError";

export class RecordatorioPermisoError extends BaseError {
	constructor(
		mensaje = "Solo el creador o un administrador puede modificar este recordatorio",
	) {
		super(mensaje, 403);
	}
}
