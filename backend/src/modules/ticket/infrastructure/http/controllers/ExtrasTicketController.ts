import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { descarga } from "@/core/shared/infrastructure/http/descarga";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type { ArchivosTicketUseCases } from "../../../application/useCases/ArchivosTicketUseCases";
import type { TareasTicketUseCases } from "../../../application/useCases/TareasTicketUseCases";
import { TicketInvalidoError } from "../../../domain/error/TicketInvalidoError";
import {
	archivoTicketParamsSchema,
	convertirTicketSchema,
	subirArchivoTicketQuerySchema,
	tareaTicketParamsSchema,
	ticketParamsSchema,
	vincularTareaSchema,
} from "../schemas/ticketSchemas";

/** Archivos y tareas vinculadas de un ticket. */
export class ExtrasTicketController extends BaseController {
	constructor(
		private readonly archivos: ArchivosTicketUseCases,
		private readonly tareas: TareasTicketUseCases,
	) {
		super();
	}

	listarArchivos = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				ticketParamsSchema,
				c.req.param(),
			);
			return this.ok(
				c,
				await this.archivos.listar(c.get("usuario").id, organizacionId, id),
			);
		});

	subirArchivo = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				ticketParamsSchema,
				c.req.param(),
			);
			const { mensajeId } = validate(
				subirArchivoTicketQuerySchema,
				c.req.query(),
			);
			const { archivo } = await c.req.parseBody();
			if (!(archivo instanceof File)) {
				throw new TicketInvalidoError("Falta el archivo en el campo «archivo»");
			}
			return this.created(
				c,
				await this.archivos.subir(
					c.get("usuario").id,
					organizacionId,
					id,
					{
						nombre: archivo.name,
						datos: new Uint8Array(await archivo.arrayBuffer()),
					},
					mensajeId,
				),
			);
		});

	descargarArchivo = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id, archivoId } = validate(
				archivoTicketParamsSchema,
				c.req.param(),
			);
			return descarga(
				c,
				await this.archivos.descargar(
					c.get("usuario").id,
					organizacionId,
					id,
					archivoId,
				),
			);
		});

	eliminarArchivo = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id, archivoId } = validate(
				archivoTicketParamsSchema,
				c.req.param(),
			);
			await this.archivos.eliminar(
				c.get("usuario").id,
				organizacionId,
				id,
				archivoId,
			);
			return c.body(null, 204);
		});

	convertir = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				ticketParamsSchema,
				c.req.param(),
			);
			const destino = validate(convertirTicketSchema, await c.req.json());
			return this.created(
				c,
				await this.tareas.convertir(
					c.get("usuario").id,
					organizacionId,
					id,
					destino,
				),
			);
		});

	vincular = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id } = validate(
				ticketParamsSchema,
				c.req.param(),
			);
			const { tareaId } = validate(vincularTareaSchema, await c.req.json());
			await this.tareas.vincular(
				c.get("usuario").id,
				organizacionId,
				id,
				tareaId,
			);
			return c.body(null, 204);
		});

	desvincular = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, id, tareaId } = validate(
				tareaTicketParamsSchema,
				c.req.param(),
			);
			await this.tareas.desvincular(
				c.get("usuario").id,
				organizacionId,
				id,
				tareaId,
			);
			return c.body(null, 204);
		});
}
