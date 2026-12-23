import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { descarga } from "@/core/shared/infrastructure/http/descarga";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type {
	DescargarArchivoUseCase,
	EliminarArchivoUseCase,
	ObtenerArchivosUseCase,
	SubirArchivoUseCase,
} from "../../../application/useCases/ArchivosUseCases";
import type { DestinoArchivo } from "../../../domain/DestinoArchivo";
import { AdjuntoInvalidoError } from "../../../domain/error/AdjuntoInvalidoError";
import { archivoIdSchema, destinoIdSchema } from "../schemas/adjuntoSchemas";

/** Archivos de `/api/tareas/{id}/archivos` o `/api/notas/{id}/archivos`. */
export class ArchivoController extends BaseController {
	constructor(
		private readonly destino: (id: number) => DestinoArchivo,
		private readonly useCases: {
			subir: SubirArchivoUseCase;
			obtenerTodos: ObtenerArchivosUseCase;
			descargar: DescargarArchivoUseCase;
			eliminar: EliminarArchivoUseCase;
		},
	) {
		super();
	}

	obtenerTodos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(destinoIdSchema, c.req.param());
			return this.ok(
				c,
				await this.useCases.obtenerTodos.ejecutar(
					c.get("usuario").id,
					this.destino(id),
				),
			);
		});

	subir = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id } = validate(destinoIdSchema, c.req.param());
			const { archivo } = await c.req.parseBody();
			if (!(archivo instanceof File)) {
				throw new AdjuntoInvalidoError(
					"Falta el archivo en el campo «archivo»",
				);
			}
			return this.created(
				c,
				await this.useCases.subir.ejecutar(
					c.get("usuario").id,
					this.destino(id),
					{
						nombre: archivo.name,
						datos: new Uint8Array(await archivo.arrayBuffer()),
					},
				),
			);
		});

	descargar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id, archivoId } = validate(archivoIdSchema, c.req.param());
			return descarga(
				c,
				await this.useCases.descargar.ejecutar(
					c.get("usuario").id,
					this.destino(id),
					archivoId,
				),
			);
		});

	eliminar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { id, archivoId } = validate(archivoIdSchema, c.req.param());
			await this.useCases.eliminar.ejecutar(
				c.get("usuario").id,
				this.destino(id),
				archivoId,
			);
			return c.body(null, 204);
		});
}
