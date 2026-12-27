import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";

export class TagsAjenosError extends BaseError {
	constructor() {
		super("Alguno de los tags no existe", 400, {
			codigo: CODIGOS_ERROR.TAGS_AJENOS,
		});
	}
}
