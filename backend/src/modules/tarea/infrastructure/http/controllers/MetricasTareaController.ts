import type { Context } from "hono";
import type { ObtenerMetricasTareasUseCase } from "../../../application/useCases/ObtenerMetricasTareasUseCase";
import { metricasTareasSchema } from "../schemas/metricasSchemas";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";

const DIAS_POR_DEFECTO = 84;
const dia = (fecha: Date) => fecha.toISOString().slice(0, 10);

export class MetricasTareaController extends BaseController {
	constructor(private readonly metricas: ObtenerMetricasTareasUseCase) {
		super();
	}

	ejecutar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const filtro = validate(metricasTareasSchema, c.req.query());
			const hasta = filtro.hasta ?? dia(new Date());
			const desde =
				filtro.desde ??
				dia(
					new Date(new Date(hasta).getTime() - (DIAS_POR_DEFECTO - 1) * 864e5),
				);
			return this.ok(
				c,
				await this.metricas.ejecutar(c.get("usuario").id, {
					...filtro,
					desde,
					hasta,
				}),
			);
		});
}
