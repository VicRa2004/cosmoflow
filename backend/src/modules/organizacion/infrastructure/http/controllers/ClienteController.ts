import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type { CancelarInvitacionUseCase } from "../../../application/useCases/CancelarInvitacionUseCase";
import type {
	CambiarProyectosClienteUseCase,
	ObtenerClientesUseCase,
	RevocarClienteUseCase,
} from "../../../application/useCases/ClientesUseCases";
import type { InvitarUseCase } from "../../../application/useCases/InvitarUseCase";
import type { ObtenerInvitacionesUseCase } from "../../../application/useCases/ObtenerInvitacionesUseCase";
import type { ReenviarInvitacionUseCase } from "../../../application/useCases/ReenviarInvitacionUseCase";
import {
	clienteParamsSchema,
	invitacionParamsSchema,
	invitarClienteSchema,
	proyectosClienteSchema,
} from "../schemas/invitacionSchemas";
import { organizacionIdSchema } from "../schemas/organizacionSchemas";

export class ClienteController extends BaseController {
	constructor(
		private readonly useCases: {
			obtenerTodos: ObtenerClientesUseCase;
			cambiarProyectos: CambiarProyectosClienteUseCase;
			revocar: RevocarClienteUseCase;
			invitar: InvitarUseCase;
			invitaciones: ObtenerInvitacionesUseCase;
			reenviar: ReenviarInvitacionUseCase;
			cancelar: CancelarInvitacionUseCase;
		},
	) {
		super();
	}

	obtenerTodos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(organizacionIdSchema, c.req.param());
			return this.ok(
				c,
				await this.useCases.obtenerTodos.ejecutar(c.get("usuario").id, id),
			);
		});

	cambiarProyectos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id, usuarioId } = validate(clienteParamsSchema, c.req.param());
			const { proyectoIds } = validate(
				proyectosClienteSchema,
				await c.req.json(),
			);
			await this.useCases.cambiarProyectos.ejecutar(
				c.get("usuario").id,
				id,
				usuarioId,
				proyectoIds,
			);
			return c.body(null, 204);
		});

	revocar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id, usuarioId } = validate(clienteParamsSchema, c.req.param());
			await this.useCases.revocar.ejecutar(c.get("usuario").id, id, usuarioId);
			return c.body(null, 204);
		});

	invitar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(organizacionIdSchema, c.req.param());
			const { email, proyectoIds } = validate(
				invitarClienteSchema,
				await c.req.json(),
			);
			return this.created(
				c,
				await this.useCases.invitar.ejecutar(c.get("usuario").id, id, email, {
					proyectoIds,
				}),
			);
		});

	invitaciones = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(organizacionIdSchema, c.req.param());
			return this.ok(
				c,
				await this.useCases.invitaciones.ejecutar(
					c.get("usuario").id,
					id,
					"cliente",
				),
			);
		});

	reenviar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id, invitacionId } = validate(
				invitacionParamsSchema,
				c.req.param(),
			);
			return this.ok(
				c,
				await this.useCases.reenviar.ejecutar(
					c.get("usuario").id,
					id,
					invitacionId,
					"cliente",
				),
			);
		});

	cancelar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id, invitacionId } = validate(
				invitacionParamsSchema,
				c.req.param(),
			);
			await this.useCases.cancelar.ejecutar(
				c.get("usuario").id,
				id,
				invitacionId,
				"cliente",
			);
			return c.body(null, 204);
		});
}
