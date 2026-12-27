import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class ReleaseDuplicadoError extends BaseError {
	constructor(version: string) {
		super(
			`Ya existe un release con la versión «${version}» en este proyecto`,
			409,
			{
				codigo: CODIGOS_ERROR.RELEASE_DUPLICADO,
				detalles: { version },
			},
		);
	}
}
