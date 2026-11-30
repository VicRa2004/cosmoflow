import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type { ActivarRecordatorioUseCase } from "../../../application/useCases/ActivarRecordatorioUseCase";
import type { ActualizarRecordatorioUseCase } from "../../../application/useCases/ActualizarRecordatorioUseCase";
import type { CrearRecordatorioUseCase } from "../../../application/useCases/CrearRecordatorioUseCase";
import type { EliminarRecordatorioUseCase } from "../../../application/useCases/EliminarRecordatorioUseCase";
import type { ObtenerRecordatoriosUseCase } from "../../../application/useCases/ObtenerRecordatoriosUseCase";
import type { ObtenerRecordatorioUseCase } from "../../../application/useCases/ObtenerRecordatorioUseCase";
import type { PausarRecordatorioUseCase } from "../../../application/useCases/PausarRecordatorioUseCase";
import {
	actualizarRecordatorioSchema,
	crearRecordatorioSchema,
	obtenerRecordatoriosSchema,
	recordatorioIdSchema,
} from "../schemas/recordatorioSchemas";

export class RecordatorioController extends BaseController {
	constructor(
		private readonly useCases: {
			crear: CrearRecordatorioUseCase;
			obtenerTodos: ObtenerRecordatoriosUseCase;
			obtenerUno: ObtenerRecordatorioUseCase;
			actualizar: ActualizarRecordatorioUseCase;
			pausar: PausarRecordatorioUseCase;
			activar: ActivarRecordatorioUseCase;
			eliminar: EliminarRecordatorioUseCase;
		},
	) {
		super();
	}

	crear = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(crearRecordatorioSchema, await c.req.json());
			return this.created(
				c,
				await this.useCases.crear.ejecutar(c.get("usuario").id, dto),
			);
		});

	obtenerTodos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(obtenerRecordatoriosSchema, c.req.query());
			return this.ok(
				c,
				await this.useCases.obtenerTodos.ejecutar(c.get("usuario").id, dto),
			);
		});

	obtenerUno = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(recordatorioIdSchema, c.req.param());
			return this.ok(
				c,
				await this.useCases.obtenerUno.ejecutar(c.get("usuario").id, id),
			);
		});

	actualizar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(recordatorioIdSchema, c.req.param());
			const dto = validate(actualizarRecordatorioSchema, await c.req.json());
			return this.ok(
				c,
				await this.useCases.actualizar.ejecutar(c.get("usuario").id, id, dto),
			);
		});

	pausar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(recordatorioIdSchema, c.req.param());
			return this.ok(
				c,
				await this.useCases.pausar.ejecutar(c.get("usuario").id, id),
			);
		});

	activar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(recordatorioIdSchema, c.req.param());
			return this.ok(
				c,
				await this.useCases.activar.ejecutar(c.get("usuario").id, id),
			);
		});

	eliminar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(recordatorioIdSchema, c.req.param());
			await this.useCases.eliminar.ejecutar(c.get("usuario").id, id);
			return c.body(null, 204);
		});
}
