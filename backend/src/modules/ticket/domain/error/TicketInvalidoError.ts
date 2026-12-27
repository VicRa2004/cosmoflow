import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class TicketInvalidoError extends BaseError {
	constructor(mensaje: string) {
		super(mensaje, 400, { codigo: CODIGOS_ERROR.TICKET_INVALIDO });
	}
}
