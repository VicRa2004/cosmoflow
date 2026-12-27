import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

/** También para lo ajeno: otra organización u otro cliente no se distinguen de lo inexistente. */
export class TicketNoEncontradoError extends BaseError {
	constructor(mensaje = "Ticket no encontrado") {
		super(mensaje, 404, { codigo: CODIGOS_ERROR.NO_ENCONTRADO });
	}
}
