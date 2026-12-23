import { BaseError } from "@/core/shared/domain/error/BaseError";

/** También para lo ajeno: otra organización u otro cliente no se distinguen de lo inexistente. */
export class TicketNoEncontradoError extends BaseError {
	constructor(mensaje = "Ticket no encontrado") {
		super(mensaje, 404);
	}
}
