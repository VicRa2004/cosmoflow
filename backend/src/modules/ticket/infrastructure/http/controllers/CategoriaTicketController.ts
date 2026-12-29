import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type { CategoriasTicketUseCases } from "../../../application/useCases/CategoriasTicketUseCases";
import {
	categoriaTicketParamsSchema,
	categoriaTicketSchema,
	organizacionParamSchema,
} from "../schemas/ticketSchemas";

export class CategoriaTicketController extends BaseController {
	constructor(private readonly categorias: CategoriasTicketUseCases) {
		super();
	}

	obtenerTodos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId } = validate(
				organizacionParamSchema,
				c.req.param(),
			);
			return this.ok(
				c,
				await this.categorias.listar(c.get("usuario").id, organizacionId),
			);
		});

	crear = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId } = validate(
				organizacionParamSchema,
				c.req.param(),
			);
			const { nombre } = validate(categoriaTicketSchema, await c.req.json());
			return this.created(
				c,
				await this.categorias.crear(
					c.get("usuario").id,
					organizacionId,
					nombre,
				),
			);
		});

	actualizar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				categoriaTicketParamsSchema,
				c.req.param(),
			);
			const { nombre } = validate(categoriaTicketSchema, await c.req.json());
			return this.ok(
				c,
				await this.categorias.renombrar(
					c.get("usuario").id,
					organizacionId,
					id,
					nombre,
				),
			);
		});

	eliminar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				categoriaTicketParamsSchema,
				c.req.param(),
			);
			await this.categorias.eliminar(c.get("usuario").id, organizacionId, id);
			return c.body(null, 204);
		});
}
