import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class ArtefactoDemasiadoGrandeError extends BaseError {
	constructor(maxBytes: number) {
		super(
			`El artefacto no puede superar los ${Math.round(maxBytes / 1024 / 1024)} MB`,
			413,
			{
				codigo: CODIGOS_ERROR.ARCHIVO_DEMASIADO_GRANDE,
				detalles: { maxBytes },
			},
		);
	}
}
