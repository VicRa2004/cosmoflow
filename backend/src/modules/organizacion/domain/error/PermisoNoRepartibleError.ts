import { BaseError } from "@/core/shared/domain/error/BaseError";

export class PermisoNoRepartibleError extends BaseError {
	constructor() {
		super("No puedes dar ni quitar permisos que tú no tienes", 403);
	}
}
