import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";
import { DIAS_REAPERTURA } from "../Ticket";

export class TicketConflictoError extends BaseError {
	constructor(
		mensaje = `Han pasado más de ${DIAS_REAPERTURA} días desde que se resolvió: abre un ticket nuevo`,
	) {
		super(mensaje, 409, { codigo: CODIGOS_ERROR.TICKET_CONFLICTO });
	}
}
