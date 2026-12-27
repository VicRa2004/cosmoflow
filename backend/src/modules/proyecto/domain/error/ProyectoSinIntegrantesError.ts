import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

/** RN-31: eliminar el equipo dejaría proyectos sin integrantes. */
export class ProyectoSinIntegrantesError extends BaseError {
	constructor(proyectos: string[]) {
		super(
			`No se puede eliminar: ${proyectos.map((p) => `«${p}»`).join(", ")} se quedaría sin integrantes. Asígnale otro equipo o una persona antes`,
			409,
			{
				codigo: CODIGOS_ERROR.PROYECTO_SIN_INTEGRANTES,
				detalles: { proyectos },
			},
		);
	}
}
