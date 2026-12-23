import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type {
	ActualizarTicketUseCase,
	CerrarTicketUseCase,
	ReabrirTicketUseCase,
	ResponderTicketUseCase,
} from "../../../application/useCases/CambiarTicketUseCases";
import type {
	ObtenerTicketsUseCase,
	ObtenerTicketUseCase,
} from "../../../application/useCases/ConsultarTicketsUseCases";
import type { CrearTicketUseCase } from "../../../application/useCases/CrearTicketUseCase";
import {
	actualizarTicketSchema,
	crearTicketSchema,
	obtenerTicketsSchema,
	organizacionParamSchema,
	responderTicketSchema,
	ticketParamsSchema,
} from "../schemas/ticketSchemas";

export class TicketController extends BaseController {
	constructor(
		private readonly useCases: {
			crear: CrearTicketUseCase;
			obtenerTodos: ObtenerTicketsUseCase;
			obtenerUno: ObtenerTicketUseCase;
			actualizar: ActualizarTicketUseCase;
			responder: ResponderTicketUseCase;
			cerrar: CerrarTicketUseCase;
			reabrir: ReabrirTicketUseCase;
		},
	) {
		super();
	}

	crear = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId } = validate(
				organizacionParamSchema,
				c.req.param(),
			);
			const dto = validate(crearTicketSchema, await c.req.json());
			return this.created(
				c,
				await this.useCases.crear.ejecutar(
					c.get("usuario").id,
					organizacionId,
					dto,
				),
			);
		});

	obtenerTodos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId } = validate(
				organizacionParamSchema,
				c.req.param(),
			);
			const filtros = validate(obtenerTicketsSchema, c.req.query());
			return this.ok(
				c,
				await this.useCases.obtenerTodos.ejecutar(
					c.get("usuario").id,
					organizacionId,
					filtros,
				),
			);
		});

	obtenerUno = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				ticketParamsSchema,
				c.req.param(),
			);
			return this.ok(
				c,
				await this.useCases.obtenerUno.ejecutar(
					c.get("usuario").id,
					organizacionId,
					id,
				),
			);
		});

	actualizar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				ticketParamsSchema,
				c.req.param(),
			);
			const dto = validate(actualizarTicketSchema, await c.req.json());
			return this.ok(
				c,
				await this.useCases.actualizar.ejecutar(
					c.get("usuario").id,
					organizacionId,
					id,
					dto,
				),
			);
		});

	responder = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				ticketParamsSchema,
				c.req.param(),
			);
			const dto = validate(responderTicketSchema, await c.req.json());
			return this.created(
				c,
				await this.useCases.responder.ejecutar(
					c.get("usuario").id,
					organizacionId,
					id,
					dto,
				),
			);
		});

	cerrar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				ticketParamsSchema,
				c.req.param(),
			);
			return this.ok(
				c,
				await this.useCases.cerrar.ejecutar(
					c.get("usuario").id,
					organizacionId,
					id,
				),
			);
		});

	reabrir = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				ticketParamsSchema,
				c.req.param(),
			);
			return this.ok(
				c,
				await this.useCases.reabrir.ejecutar(
					c.get("usuario").id,
					organizacionId,
					id,
				),
			);
		});
}
