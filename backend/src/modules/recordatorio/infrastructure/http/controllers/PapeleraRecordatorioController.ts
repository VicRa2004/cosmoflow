import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type { EliminarRecordatorioDefinitivoUseCase } from "../../../application/useCases/EliminarRecordatorioDefinitivoUseCase";
import type { ObtenerPapeleraRecordatoriosUseCase } from "../../../application/useCases/ObtenerPapeleraRecordatoriosUseCase";
import type { RestaurarRecordatorioUseCase } from "../../../application/useCases/RestaurarRecordatorioUseCase";
import {
	papeleraRecordatoriosSchema,
	recordatorioIdSchema,
} from "../schemas/recordatorioSchemas";

export class PapeleraRecordatorioController extends BaseController {
	constructor(
		private readonly useCases: {
			obtenerTodos: ObtenerPapeleraRecordatoriosUseCase;
			restaurar: RestaurarRecordatorioUseCase;
			eliminar: EliminarRecordatorioDefinitivoUseCase;
		},
	) {
		super();
	}

	obtenerTodos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(papeleraRecordatoriosSchema, c.req.query());
			return this.ok(
				c,
				await this.useCases.obtenerTodos.ejecutar(c.get("usuario").id, dto),
			);
		});

	restaurar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(recordatorioIdSchema, c.req.param());
			await this.useCases.restaurar.ejecutar(c.get("usuario").id, id);
			return c.body(null, 204);
		});

	eliminar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(recordatorioIdSchema, c.req.param());
			await this.useCases.eliminar.ejecutar(c.get("usuario").id, id);
			return c.body(null, 204);
		});
}
