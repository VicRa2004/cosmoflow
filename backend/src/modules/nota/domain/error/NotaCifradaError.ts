import { BaseError } from "@/core/shared/domain/error/BaseError";

export class NotaCifradaError extends BaseError {
	constructor() {
		super(
			"La nota está cifrada: su contenido solo se cambia desde la web, desbloqueándola o quitando el cifrado",
			409,
		);
	}
}
