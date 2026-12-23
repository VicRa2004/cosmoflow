import { BaseError } from "@/core/shared/domain/error/BaseError";

export class FaltaContenidoError extends BaseError {
	constructor() {
		super("Para quitar el cifrado hay que enviar el contenido", 400);
	}
}
