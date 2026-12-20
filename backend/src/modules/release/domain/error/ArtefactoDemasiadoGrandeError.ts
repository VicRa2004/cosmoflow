import { BaseError } from "@/core/shared/domain/error/BaseError";

export class ArtefactoDemasiadoGrandeError extends BaseError {
	constructor(maxBytes: number) {
		super(
			`El artefacto no puede superar los ${Math.round(maxBytes / 1024 / 1024)} MB`,
			413,
		);
	}
}
