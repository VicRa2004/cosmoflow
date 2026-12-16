import { BaseError } from "@/core/shared/domain/error/BaseError";

export class ArtefactoNoEncontradoError extends BaseError {
	constructor() {
		super("Artefacto no encontrado", 404);
	}
}
