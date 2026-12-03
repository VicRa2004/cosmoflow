import { BaseError } from "@/core/shared/domain/error/BaseError";

export class VersionNotaNoEncontradaError extends BaseError {
	constructor() {
		super("Versión no encontrada", 404);
	}
}
