import { BaseError } from "@/core/shared/domain/error/BaseError";

export class RecordatorioNoEncontradoError extends BaseError {
	constructor() {
		super("Recordatorio no encontrado", 404);
	}
}
