import type { Context } from "hono";
import { BaseController } from "@/core/shared/infrastructure/http/base.controller";
import { validate } from "@/core/shared/infrastructure/libs/validate";
import type { AuthEnv } from "@/modules/auth";
import type { DescargarArtefactoUseCase } from "../../../application/useCases/DescargarArtefactoUseCase";
import type { EliminarArtefactoUseCase } from "../../../application/useCases/EliminarArtefactoUseCase";
import type { SubirArtefactoUseCase } from "../../../application/useCases/SubirArtefactoUseCase";
import { ArtefactoInvalidoError } from "../../../domain/error/ArtefactoInvalidoError";
import {
	artefactoParamsSchema,
	releaseParamsSchema,
	subirArtefactoQuerySchema,
} from "../schemas/releaseSchemas";

/** `filename` ASCII de respaldo y `filename*` con el nombre real (RFC 6266). */
const disposicion = (nombre: string) =>
	`attachment; filename="${nombre.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(nombre)}`;

export class ArtefactoReleaseController extends BaseController {
	constructor(
		private readonly useCases: {
			subir: SubirArtefactoUseCase;
			descargar: DescargarArtefactoUseCase;
			eliminar: EliminarArtefactoUseCase;
		},
	) {
		super();
	}

	subir = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, proyectoId, id } = validate(
				releaseParamsSchema,
				c.req.param(),
			);
			const body = await c.req.parseBody();
			const archivo = body.archivo;
			if (!(archivo instanceof File)) {
				throw new ArtefactoInvalidoError(
					"Falta el archivo en el campo «archivo»",
				);
			}
			const rawPlataforma =
				c.req.query("plataforma") ??
				(typeof body.plataforma === "string" && body.plataforma.trim() !== ""
					? body.plataforma
					: undefined);
			const { plataforma } = validate(subirArtefactoQuerySchema, {
				plataforma: rawPlataforma,
			});

			return this.created(
				c,
				await this.useCases.subir.ejecutar(
					{ usuarioId: c.get("usuario").id, organizacionId, proyectoId },
					id,
					{
						nombre: archivo.name,
						datos: new Uint8Array(await archivo.arrayBuffer()),
						plataforma,
					},
				),
			);
		});

	descargar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, proyectoId, id, artefactoId } = validate(
				artefactoParamsSchema,
				c.req.param(),
			);
			const { datos, tipo, nombre } = await this.useCases.descargar.ejecutar(
				{ usuarioId: c.get("usuario").id, organizacionId, proyectoId },
				id,
				artefactoId,
			);
			c.header("Content-Type", tipo);
			c.header("Content-Disposition", disposicion(nombre));
			c.header("X-Content-Type-Options", "nosniff");
			c.header("Content-Security-Policy", "sandbox");
			c.header("Cache-Control", "private, no-store");
			return c.body(datos);
		});

	eliminar = (c: Context<AuthEnv>): Promise<Response> =>
		this.executeSafely(c, async () => {
			const { organizacionId, proyectoId, id, artefactoId } = validate(
				artefactoParamsSchema,
				c.req.param(),
			);
			await this.useCases.eliminar.ejecutar(
				{ usuarioId: c.get("usuario").id, organizacionId, proyectoId },
				id,
				artefactoId,
			);
			return c.body(null, 204);
		});
}
