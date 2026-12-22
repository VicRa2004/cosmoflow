import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type { AmbitoRelease } from "../../../application/dtos/ReleaseDto";
import type { ActualizarReleaseUseCase } from "../../../application/useCases/ActualizarReleaseUseCase";
import type { CrearReleaseUseCase } from "../../../application/useCases/CrearReleaseUseCase";
import type { EliminarReleaseUseCase } from "../../../application/useCases/EliminarReleaseUseCase";
import type { ObtenerReleasesUseCase } from "../../../application/useCases/ObtenerReleasesUseCase";
import type { ObtenerReleaseUseCase } from "../../../application/useCases/ObtenerReleaseUseCase";
import {
	actualizarReleaseSchema,
	crearReleaseSchema,
	obtenerReleasesQuerySchema,
	proyectoScopeParamSchema,
	releaseParamsSchema,
} from "../schemas/releaseSchemas";

export class ReleaseController extends BaseController {
	constructor(
		private readonly useCases: {
			obtenerTodos: ObtenerReleasesUseCase;
			obtenerUno: ObtenerReleaseUseCase;
			crear: CrearReleaseUseCase;
			actualizar: ActualizarReleaseUseCase;
			eliminar: EliminarReleaseUseCase;
		},
	) {
		super();
	}

	private ambito(c: Context<AuthEnv>): AmbitoRelease {
		const { organizacionId, proyectoId } = validate(
			proyectoScopeParamSchema,
			c.req.param(),
		);
		return { usuarioId: c.get("usuario").id, organizacionId, proyectoId };
	}

	private id(c: Context<AuthEnv>): number {
		return validate(releaseParamsSchema, c.req.param()).id;
	}

	obtenerTodos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { estado } = validate(obtenerReleasesQuerySchema, c.req.query());
			return this.ok(
				c,
				await this.useCases.obtenerTodos.ejecutar(this.ambito(c), estado),
			);
		});

	obtenerUno = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () =>
			this.ok(
				c,
				await this.useCases.obtenerUno.ejecutar(this.ambito(c), this.id(c)),
			),
		);

	crear = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(crearReleaseSchema, await c.req.json());
			return this.created(
				c,
				await this.useCases.crear.ejecutar(this.ambito(c), dto),
			);
		});

	actualizar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(actualizarReleaseSchema, await c.req.json());
			return this.ok(
				c,
				await this.useCases.actualizar.ejecutar(
					this.ambito(c),
					this.id(c),
					dto,
				),
			);
		});

	eliminar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			await this.useCases.eliminar.ejecutar(this.ambito(c), this.id(c));
			return c.body(null, 204);
		});
}
