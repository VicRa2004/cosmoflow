import type { Context } from "hono";
import type { ActualizarNotaUseCase } from "../../../application/useCases/ActualizarNotaUseCase";
import type { CrearNotaUseCase } from "../../../application/useCases/CrearNotaUseCase";
import type { DuplicarNotaUseCase } from "../../../application/useCases/DuplicarNotaUseCase";
import type { EliminarNotaUseCase } from "../../../application/useCases/EliminarNotaUseCase";
import type { ImportarNotasUseCase } from "../../../application/useCases/ImportarNotasUseCase";
import type { ObtenerEnlacesEntrantesUseCase } from "../../../application/useCases/ObtenerEnlacesEntrantesUseCase";
import type { ObtenerIndiceNotasUseCase } from "../../../application/useCases/ObtenerIndiceNotasUseCase";
import type { ObtenerNotaUseCase } from "../../../application/useCases/ObtenerNotaUseCase";
import type { ObtenerNotasUseCase } from "../../../application/useCases/ObtenerNotasUseCase";
import {
	actualizarNotaSchema,
	crearNotaSchema,
	importarNotasSchema,
	obtenerIndiceNotasSchema,
	obtenerNotasSchema,
	notaIdSchema,
} from "../schemas/notaSchemas";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import {
	etagDeVersion,
	resolverVersionEsperada,
} from "@/core/shared/infrastructure/http/concurrencia";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";

/** Cada handler opera sobre las notas del usuario autenticado. */
export class NotaController extends BaseController {
	// Objeto con nombres y no posicional: varios casos de uso tienen la misma forma (`ejecutar(id)`).
	constructor(
		private readonly useCases: {
			crear: CrearNotaUseCase;
			obtenerTodos: ObtenerNotasUseCase;
			obtenerIndice: ObtenerIndiceNotasUseCase;
			obtenerUno: ObtenerNotaUseCase;
			actualizar: ActualizarNotaUseCase;
			eliminar: EliminarNotaUseCase;
			duplicar: DuplicarNotaUseCase;
			importar: ImportarNotasUseCase;
			enlacesEntrantes: ObtenerEnlacesEntrantesUseCase;
		},
	) {
		super();
	}

	crear = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(crearNotaSchema, await c.req.json());
			const nota = await this.useCases.crear.ejecutar(c.get("usuario").id, dto);
			c.header("ETag", etagDeVersion(nota.version));
			return this.created(c, nota);
		});

	obtenerTodos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(obtenerNotasSchema, c.req.query());
			return this.ok(
				c,
				await this.useCases.obtenerTodos.ejecutar(c.get("usuario").id, dto),
			);
		});

	obtenerIndice = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(obtenerIndiceNotasSchema, c.req.query());
			return this.ok(
				c,
				await this.useCases.obtenerIndice.ejecutar(c.get("usuario").id, dto),
			);
		});

	obtenerUno = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(notaIdSchema, c.req.param());
			const nota = await this.useCases.obtenerUno.ejecutar(
				c.get("usuario").id,
				id,
			);
			c.header("ETag", etagDeVersion(nota.version));
			return this.ok(c, nota);
		});

	actualizar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(notaIdSchema, c.req.param());
			const dto = validate(actualizarNotaSchema, await c.req.json());
			const versionEsperada = resolverVersionEsperada(c, dto.versionEsperada);
			const nota = await this.useCases.actualizar.ejecutar(
				c.get("usuario").id,
				id,
				{ ...dto, versionEsperada },
			);
			c.header("ETag", etagDeVersion(nota.version));
			return this.ok(c, nota);
		});

	eliminar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(notaIdSchema, c.req.param());
			await this.useCases.eliminar.ejecutar(c.get("usuario").id, id);
			return c.body(null, 204);
		});

	enlacesEntrantes = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(notaIdSchema, c.req.param());
			return this.ok(
				c,
				await this.useCases.enlacesEntrantes.ejecutar(c.get("usuario").id, id),
			);
		});

	importar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const dto = validate(importarNotasSchema, await c.req.json());
			return this.created(
				c,
				await this.useCases.importar.ejecutar(c.get("usuario").id, dto),
			);
		});

	duplicar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(notaIdSchema, c.req.param());
			const nota = await this.useCases.duplicar.ejecutar(
				c.get("usuario").id,
				id,
			);
			c.header("ETag", etagDeVersion(nota.version));
			return this.created(c, nota);
		});
}
