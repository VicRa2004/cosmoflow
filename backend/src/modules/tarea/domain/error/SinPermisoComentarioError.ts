import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class SinPermisoComentarioError extends BaseError {
	constructor(accion: "editar" | "eliminar") {
		super(
			accion === "editar"
				? "Solo su autor puede editar un comentario"
				: "Solo su autor o quien gestiona las tareas de ahí puede eliminar un comentario",
			403,
			{ codigo: CODIGOS_ERROR.SIN_PERMISO_RECURSO },
		);
	}
}
