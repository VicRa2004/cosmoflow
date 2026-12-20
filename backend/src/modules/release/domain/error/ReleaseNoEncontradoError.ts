import { BaseError } from "@/core/shared/domain/error/BaseError";

export class ReleaseNoEncontradoError extends BaseError {
	constructor() {
		super("Release o proyecto no encontrado", 404);
	}
}
