import { BaseError } from "@/core/shared/domain/error/BaseError";

export class ArtefactoInvalidoError extends BaseError {
	constructor(message: string) {
		super(message, 400);
	}
}
