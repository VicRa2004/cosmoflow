import {
	BaseError,
	type OpcionesBaseError,
} from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class TareaInvalidaError extends BaseError {
	constructor(mensaje: string, opciones?: OpcionesBaseError) {
		super(mensaje, 400, {
			codigo: opciones?.codigo ?? CODIGOS_ERROR.TAREA_INVALIDA,
			detalles: opciones?.detalles,
		});
	}
}
