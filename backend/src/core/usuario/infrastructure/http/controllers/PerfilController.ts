import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type { ActualizarPerfilUseCase } from "../../../application/useCases/ActualizarPerfilUseCase";
import type { ObtenerPerfilUseCase } from "../../../application/useCases/ObtenerPerfilUseCase";
import { actualizarPerfilSchema } from "../schemas/perfilSchemas";

export class PerfilController extends BaseController {
	constructor(
		private readonly useCases: {
			obtener: ObtenerPerfilUseCase;
			actualizar: ActualizarPerfilUseCase;
		},
	) {
		super();
	}

	obtener = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () =>
			this.ok(c, await this.useCases.obtener.ejecutar(c.get("usuario").id)),
		);

	actualizar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { fechaNacimiento } = validate(
				actualizarPerfilSchema,
				await c.req.json(),
			);
			return this.ok(
				c,
				await this.useCases.actualizar.ejecutar(
					c.get("usuario").id,
					fechaNacimiento,
				),
			);
		});
}
