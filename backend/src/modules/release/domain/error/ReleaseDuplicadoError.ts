import { BaseError } from "@/core/shared/domain/error/BaseError";

export class ReleaseDuplicadoError extends BaseError {
	constructor(version: string) {
		super(
			`Ya existe un release con la versión «${version}» en este proyecto`,
			409,
		);
	}
}
