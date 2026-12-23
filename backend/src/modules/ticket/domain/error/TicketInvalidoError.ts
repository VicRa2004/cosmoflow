import { BaseError } from "@/core/shared/domain/error/BaseError";

export class TicketInvalidoError extends BaseError {
	constructor(mensaje: string) {
		super(mensaje, 400);
	}
}
