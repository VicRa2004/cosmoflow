import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import type { AuthEnv } from "@/modules/auth";
import type { ObtenerAccesosClienteUseCase } from "../../../application/useCases/ConsultarTicketsUseCases";

export class AccesosClienteController extends BaseController {
	constructor(private readonly obtener: ObtenerAccesosClienteUseCase) {
		super();
	}

	ejecutar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () =>
			this.ok(c, await this.obtener.ejecutar(c.get("usuario").id)),
		);
}
