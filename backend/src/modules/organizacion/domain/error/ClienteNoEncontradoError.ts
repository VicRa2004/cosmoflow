import { BaseError } from "@/core/shared/domain/error/BaseError";

export class ClienteNoEncontradoError extends BaseError {
	constructor() {
		super("Esa persona no es cliente de la organización", 404);
	}
}
