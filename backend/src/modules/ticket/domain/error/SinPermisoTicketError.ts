import { BaseError } from "@/core/shared/domain/error/BaseError";

export class SinPermisoTicketError extends BaseError {
	constructor() {
		super("No tienes permiso para hacer esto con los tickets", 403);
	}
}
