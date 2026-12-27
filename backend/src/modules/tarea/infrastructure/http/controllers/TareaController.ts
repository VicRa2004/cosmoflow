import type { Context } from "hono";
import type { AccionLoteTareasUseCase } from "../../../application/useCases/AccionLoteTareasUseCase";
import type { ActualizarTareaUseCase } from "../../../application/useCases/ActualizarTareaUseCase";
import type { CrearTareaUseCase } from "../../../application/useCases/CrearTareaUseCase";
import type { DuplicarTareaUseCase } from "../../../application/useCases/DuplicarTareaUseCase";
import type { EliminarLoteTareasUseCase } from "../../../application/useCases/EliminarLoteTareasUseCase";
import type { EliminarTareaUseCase } from "../../../application/useCases/EliminarTareaUseCase";
import type { ObtenerTareaUseCase } from "../../../application/useCases/ObtenerTareaUseCase";
import type { ObtenerPendientesUseCase } from "../../../application/useCases/ObtenerPendientesUseCase";
import type { ObtenerTareasUseCase } from "../../../application/useCases/ObtenerTareasUseCase";
import type { ObtenerEstadisticasTareasUseCase } from "../../../application/useCases/ObtenerEstadisticasTareasUseCase";
import type { ObtenerCalendarioUseCase } from "../../../application/useCases/ObtenerCalendarioUseCase";
import type { MoverTareaUseCase } from "../../../application/useCases/MoverTareaUseCase";
import {
	accionLoteTareasSchema,
	actualizarTareaSchema,
	calendarioTareasSchema,
	crearTareaSchema,
	eliminarLoteTareasSchema,
	estadisticasTareasSchema,
	moverTareaSchema,
	obtenerTareasSchema,
	pendientesSchema,
	tareaIdSchema,
} from "../schemas/tareaSchemas";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import {
	etagDeVersion,
	resolverVersionEsperada,
} from "@/core/shared/infrastructure/http/concurrencia";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";

/** Tareas personales del usuario autenticado y las de sus equipos y proyectos. */
export class TareaController extends BaseController {
	// Objeto con nombres y no posicional: varios casos de uso tienen la misma forma (`ejecutar(id)`).
	constructor(
		private readonly useCases: {
			crear: CrearTareaUseCase;
			obtenerTodos: ObtenerTareasUseCase;
			obtenerPendientes: ObtenerPendientesUseCase;
			calendario: ObtenerCalendarioUseCase;
			obtenerUno: ObtenerTareaUseCase;
			actualizar: ActualizarTareaUseCase;
			eliminar: EliminarTareaUseCase;
			duplicar: DuplicarTareaUseCase;
			accionLote: AccionLoteTareasUseCase;
			eliminarLote: EliminarLoteTareasUseCase;
			mover: MoverTareaUseCase;
			estadisticas: ObtenerEstadisticasTareasUseCase;
		},
	) {
		super();
	}

	crear = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(crearTareaSchema, await c.req.json());
			const tarea = await this.useCases.crear.ejecutar(
				c.get("usuario").id,
				dto,
			);
			c.header("ETag", etagDeVersion(tarea.version));
			return this.created(c, tarea);
		});

	obtenerTodos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(obtenerTareasSchema, c.req.query());
			return this.ok(
				c,
				await this.useCases.obtenerTodos.ejecutar(c.get("usuario").id, dto),
			);
		});

	obtenerPendientes = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(pendientesSchema, c.req.query());
			return this.ok(
				c,
				await this.useCases.obtenerPendientes.ejecutar(
					c.get("usuario").id,
					dto,
				),
			);
		});

	calendario = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { desde, hasta } = validate(calendarioTareasSchema, c.req.query());
			return this.ok(
				c,
				await this.useCases.calendario.ejecutar(
					c.get("usuario").id,
					desde,
					hasta,
				),
			);
		});

	estadisticas = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const destino = validate(estadisticasTareasSchema, c.req.query());
			return this.ok(
				c,
				await this.useCases.estadisticas.ejecutar(c.get("usuario").id, destino),
			);
		});

	obtenerUno = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(tareaIdSchema, c.req.param());
			const tarea = await this.useCases.obtenerUno.ejecutar(
				c.get("usuario").id,
				id,
			);
			c.header("ETag", etagDeVersion(tarea.version));
			return this.ok(c, tarea);
		});

	actualizar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(tareaIdSchema, c.req.param());
			const dto = validate(actualizarTareaSchema, await c.req.json());
			const versionEsperada = resolverVersionEsperada(c, dto.versionEsperada);
			const tarea = await this.useCases.actualizar.ejecutar(
				c.get("usuario").id,
				id,
				{ ...dto, versionEsperada },
			);
			c.header("ETag", etagDeVersion(tarea.version));
			return this.ok(c, tarea);
		});

	eliminar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(tareaIdSchema, c.req.param());
			await this.useCases.eliminar.ejecutar(c.get("usuario").id, id);
			return c.body(null, 204);
		});

	mover = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(tareaIdSchema, c.req.param());
			const destino = validate(moverTareaSchema, await c.req.json());
			const tarea = await this.useCases.mover.ejecutar(
				c.get("usuario").id,
				id,
				destino,
			);
			c.header("ETag", etagDeVersion(tarea.version));
			return this.ok(c, tarea);
		});

	duplicar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(tareaIdSchema, c.req.param());
			const tarea = await this.useCases.duplicar.ejecutar(
				c.get("usuario").id,
				id,
			);
			c.header("ETag", etagDeVersion(tarea.version));
			return this.created(c, tarea);
		});

	accionLote = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(accionLoteTareasSchema, await c.req.json());
			return this.ok(
				c,
				await this.useCases.accionLote.ejecutar(c.get("usuario").id, dto),
			);
		});

	eliminarLote = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { ids } = validate(eliminarLoteTareasSchema, await c.req.json());
			return this.ok(
				c,
				await this.useCases.eliminarLote.ejecutar(c.get("usuario").id, ids),
			);
		});
}
