import { BaseError } from "@/core/shared/domain/error/BaseError";

/** La tarea o nota no existe o quien pide no la ve (RN-90). */
export class DestinoNoEncontradoError extends BaseError {
	constructor() {
		super("Tarea o nota no encontrada", 404);
	}
}
