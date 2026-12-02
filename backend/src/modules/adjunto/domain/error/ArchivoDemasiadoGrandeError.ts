import { BaseError } from "@/core/shared/domain/error/BaseError";

export class ArchivoDemasiadoGrandeError extends BaseError {
	constructor(maxBytes: number) {
		super(`El archivo no puede superar los ${maxBytes / 1024 / 1024} MB`, 413);
	}
}
