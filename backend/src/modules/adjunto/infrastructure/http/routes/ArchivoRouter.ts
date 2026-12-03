import { OpenAPIHono, z } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import {
	errorResponse,
	jsonResponse,
	protectedErrorResponses,
} from "@/core/shared/infrastructure/http/openapi";
import type { PermisoGuard } from "@/core/shared/infrastructure/http/permisoGuard";
import type { AuthMiddleware } from "@/modules/auth";
import type { ArchivoController } from "../controllers/ArchivoController";
import {
	archivoDtoSchema,
	archivoIdSchema,
	destinoIdSchema,
} from "../schemas/adjuntoSchemas";

/**
 * Archivos adjuntos de una tarea o nota: se monta en `/api/tareas` y en `/api/notas`,
 * así sus permisos y los alcances de los tokens son los de la tarea o nota.
 */
export class ArchivoRouter {
	public readonly router = new OpenAPIHono();

	constructor(
		authMiddleware: AuthMiddleware,
		guard: PermisoGuard,
		controller: ArchivoController,
		recurso: "tareas" | "notas",
		maxBytes: number,
	) {
		const docs = this.router.openAPIRegistry;
		const tags = [recurso === "tareas" ? "Tareas" : "Notas"];
		const security = [{ bearerAuth: [] }];
		const destino = recurso === "tareas" ? "Tarea" : "Nota";
		const maxMb = `${maxBytes / 1024 / 1024} MB`;
		this.router.use(authMiddleware.handle);

		docs.registerPath({
			method: "get",
			path: "/{id}/archivos",
			tags,
			security,
			summary: `Archivos adjuntos de la ${destino.toLowerCase()} (los más recientes primero)`,
			request: { params: destinoIdSchema },
			responses: {
				200: jsonResponse(z.array(archivoDtoSchema), "Archivos"),
				...protectedErrorResponses(`${recurso}:leer`),
				404: errorResponse(`${destino} no encontrada`),
			},
		});
		this.router.get(
			"/:id/archivos",
			guard.handle(recurso, "leer"),
			controller.obtenerTodos,
		);

		docs.registerPath({
			method: "post",
			path: "/{id}/archivos",
			tags,
			security,
			summary: `Adjuntar un archivo (multipart, campo «archivo», máx. ${maxMb}): texto (sql, txt, md, csv, json…), PDF, Office, OpenDocument, ZIP o imagen`,
			request: {
				params: destinoIdSchema,
				body: {
					required: true,
					content: {
						"multipart/form-data": {
							schema: z.object({
								archivo: z.string().openapi({ format: "binary" }),
							}),
						},
					},
				},
			},
			responses: {
				201: jsonResponse(archivoDtoSchema, "Archivo adjuntado"),
				400: errorResponse(
					"Falta el archivo, su tipo no está permitido o el contenido no coincide con la extensión",
				),
				...protectedErrorResponses(`${recurso}:actualizar`),
				404: errorResponse(`${destino} no encontrada`),
				413: errorResponse(`El archivo supera los ${maxMb}`),
			},
		});
		this.router.post(
			"/:id/archivos",
			guard.handle(recurso, "actualizar"),
			// Margen para las cabeceras del multipart; el tamaño exacto lo valida el caso de uso.
			bodyLimit({
				maxSize: maxBytes + 64 * 1024,
				onError: (c) =>
					c.json({ error: `El archivo no puede superar los ${maxMb}` }, 413),
			}),
			controller.subir,
		);

		docs.registerPath({
			method: "get",
			path: "/{id}/archivos/{archivoId}",
			tags,
			security,
			summary:
				"Descargar un archivo adjunto (siempre como descarga, nunca se abre en el navegador)",
			request: { params: archivoIdSchema },
			responses: {
				200: {
					description: "Contenido del archivo",
					content: {
						"application/octet-stream": {
							schema: z.string().openapi({ format: "binary" }),
						},
					},
				},
				...protectedErrorResponses(`${recurso}:leer`),
				404: errorResponse("El archivo no existe o no se puede ver"),
			},
		});
		this.router.get(
			"/:id/archivos/:archivoId",
			guard.handle(recurso, "leer"),
			controller.descargar,
		);

		docs.registerPath({
			method: "delete",
			path: "/{id}/archivos/{archivoId}",
			tags,
			security,
			summary: "Quitar un archivo adjunto",
			request: { params: archivoIdSchema },
			responses: {
				204: { description: "Archivo eliminado" },
				...protectedErrorResponses(`${recurso}:actualizar`),
				404: errorResponse("El archivo no existe o no se puede ver"),
			},
		});
		this.router.delete(
			"/:id/archivos/:archivoId",
			guard.handle(recurso, "actualizar"),
			controller.eliminar,
		);
	}
}
