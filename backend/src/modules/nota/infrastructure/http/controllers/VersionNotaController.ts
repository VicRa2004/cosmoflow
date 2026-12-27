import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { etagDeVersion } from "@/core/shared/infrastructure/http/concurrencia";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type {
	ObtenerVersionesNotaUseCase,
	ObtenerVersionNotaUseCase,
	RestaurarVersionNotaUseCase,
} from "../../../application/useCases/VersionesNotaUseCases";
import { notaIdSchema, versionNotaIdSchema } from "../schemas/notaSchemas";

/** Historial de versiones de una nota: listarlas, ver una y restaurarla. */
export class VersionNotaController extends BaseController {
	constructor(
		private readonly useCases: {
			obtenerTodas: ObtenerVersionesNotaUseCase;
			obtenerUna: ObtenerVersionNotaUseCase;
			restaurar: RestaurarVersionNotaUseCase;
		},
	) {
		super();
	}

	obtenerTodas = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(notaIdSchema, c.req.param());
			return this.ok(
				c,
				await this.useCases.obtenerTodas.ejecutar(c.get("usuario").id, id),
			);
		});

	obtenerUna = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id, versionId } = validate(versionNotaIdSchema, c.req.param());
			return this.ok(
				c,
				await this.useCases.obtenerUna.ejecutar(
					c.get("usuario").id,
					id,
					versionId,
				),
			);
		});

	restaurar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id, versionId } = validate(versionNotaIdSchema, c.req.param());
			const nota = await this.useCases.restaurar.ejecutar(
				c.get("usuario").id,
				id,
				versionId,
			);
			c.header("ETag", etagDeVersion(nota.version));
			return this.ok(c, nota);
		});
}
