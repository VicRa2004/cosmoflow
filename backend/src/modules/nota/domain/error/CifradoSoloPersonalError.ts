import { BaseError } from "@/core/shared/domain/error/BaseError";

export class CifradoSoloPersonalError extends BaseError {
	constructor() {
		super("Solo se pueden cifrar las notas personales", 400);
	}
}
