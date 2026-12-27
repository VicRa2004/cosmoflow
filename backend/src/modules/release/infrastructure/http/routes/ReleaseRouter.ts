import { OpenAPIHono, z } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import { idempotencia } from "@/core/shared/infrastructure/http/idempotencia";
import {
	errorResponse,
	idempotencyKeyHeaderSchema,
	jsonResponse,
	protectedErrorResponses,
} from "@/core/shared/infrastructure/http/openapi";
import type { PermisoGuard } from "@/core/shared/infrastructure/http/permisoGuard";
import type { AuthMiddleware } from "@/modules/auth";
import type { ArtefactoReleaseController } from "../controllers/ArtefactoReleaseController";
import type { ReleaseController } from "../controllers/ReleaseController";
import {
	actualizarReleaseSchema,
	artefactoParamsSchema,
	artefactoReleaseDtoSchema,
	crearReleaseSchema,
	obtenerReleasesQuerySchema,
	proyectoScopeParamSchema,
	releaseDtoSchema,
	releaseParamsSchema,
	subirArtefactoQuerySchema,
} from "../schemas/releaseSchemas";

const tags = ["Releases"];
const security = [{ bearerAuth: [] }];
const recurso = "organizaciones";
const json = <T extends z.ZodType>(schema: T) => ({
	required: true,
	content: { "application/json": { schema } },
});

/** Se monta en `/api/organizaciones/:organizacionId/proyectos/:proyectoId/releases`. */
export class ReleaseRouter {
	public readonly router = new OpenAPIHono();

	constructor(
		authMiddleware: AuthMiddleware,
		guard: PermisoGuard,
		releaseController: ReleaseController,
		artefactoController: ArtefactoReleaseController,
		maxBytes: number,
	) {
		const docs = this.router.openAPIRegistry;
		const leer = guard.handle(recurso, "leer");
		const actualizar = guard.handle(recurso, "actualizar");
		const maxMb = `${Math.round(maxBytes / 1024 / 1024)} MB`;
		this.router.use(authMiddleware.handle);

		docs.registerPath({
			method: "get",
			path: "/",
			tags,
			security,
			summary: "Releases y builds de un proyecto (miembros o admin)",
			request: {
				params: proyectoScopeParamSchema,
				query: obtenerReleasesQuerySchema,
			},
			responses: {
				200: jsonResponse(z.array(releaseDtoSchema), "Releases del proyecto"),
				...protectedErrorResponses(`${recurso}:leer`),
				404: errorResponse("Proyecto no encontrado"),
			},
		});
		this.router.get("/", leer, releaseController.obtenerTodos);

		docs.registerPath({
			method: "post",
			path: "/",
			tags,
			security,
			summary: "Crear un release para el proyecto",
			request: {
				params: proyectoScopeParamSchema,
				headers: idempotencyKeyHeaderSchema,
				body: json(crearReleaseSchema),
			},
			responses: {
				201: jsonResponse(releaseDtoSchema, "Release creado"),
				400: errorResponse("Datos de versión inválidos"),
				...protectedErrorResponses(`${recurso}:actualizar`),
				404: errorResponse("Proyecto no encontrado"),
				409: errorResponse(
					"Ya existe esa versión en el proyecto o la petición idempotente sigue en curso",
				),
			},
		});
		this.router.post("/", actualizar, idempotencia, releaseController.crear);

		docs.registerPath({
			method: "get",
			path: "/{id}",
			tags,
			security,
			summary: "Obtener detalle de un release",
			request: { params: releaseParamsSchema },
			responses: {
				200: jsonResponse(releaseDtoSchema, "Detalle del release"),
				...protectedErrorResponses(`${recurso}:leer`),
				404: errorResponse("Release o proyecto no encontrado"),
			},
		});
		this.router.get("/:id", leer, releaseController.obtenerUno);

		docs.registerPath({
			method: "put",
			path: "/{id}",
			tags,
			security,
			summary: "Actualizar versión, título, notas o estado de un release",
			request: {
				params: releaseParamsSchema,
				body: json(actualizarReleaseSchema),
			},
			responses: {
				200: jsonResponse(releaseDtoSchema, "Release actualizado"),
				400: errorResponse("Datos inválidos"),
				...protectedErrorResponses(`${recurso}:actualizar`),
				404: errorResponse("Release o proyecto no encontrado"),
				409: errorResponse("Ya existe esa versión en el proyecto"),
			},
		});
		this.router.put("/:id", actualizar, releaseController.actualizar);

		docs.registerPath({
			method: "delete",
			path: "/{id}",
			tags,
			security,
			summary: "Eliminar un release y todos sus artefactos",
			request: { params: releaseParamsSchema },
			responses: {
				204: { description: "Release eliminado" },
				...protectedErrorResponses(`${recurso}:actualizar`),
				404: errorResponse("Release o proyecto no encontrado"),
			},
		});
		this.router.delete("/:id", actualizar, releaseController.eliminar);

		docs.registerPath({
			method: "post",
			path: "/{id}/artefactos",
			tags,
			security,
			summary: `Subir un artefacto o build al release (multipart, campo «archivo», máx. ${maxMb})`,
			request: {
				params: releaseParamsSchema,
				query: subirArtefactoQuerySchema,
				body: {
					required: true,
					content: {
						"multipart/form-data": {
							schema: z.object({
								archivo: z.string().openapi({ format: "binary" }),
								plataforma: z.string().optional(),
							}),
						},
					},
				},
			},
			responses: {
				201: jsonResponse(artefactoReleaseDtoSchema, "Artefacto subido"),
				400: errorResponse(
					"Falta el archivo, tipo no permitido o firma binaria inválida",
				),
				...protectedErrorResponses(`${recurso}:actualizar`),
				404: errorResponse("Release o proyecto no encontrado"),
				413: errorResponse(`El artefacto supera los ${maxMb}`),
			},
		});
		this.router.post(
			"/:id/artefactos",
			actualizar,
			bodyLimit({
				maxSize: maxBytes + 64 * 1024,
				onError: (c) =>
					c.json({ error: `El artefacto no puede superar los ${maxMb}` }, 413),
			}),
			artefactoController.subir,
		);

		docs.registerPath({
			method: "get",
			path: "/{id}/artefactos/{artefactoId}",
			tags,
			security,
			summary: "Descargar un artefacto de release",
			request: { params: artefactoParamsSchema },
			responses: {
				200: {
					description: "Contenido binario del artefacto",
					content: {
						"application/octet-stream": {
							schema: z.string().openapi({ format: "binary" }),
						},
					},
				},
				...protectedErrorResponses(`${recurso}:leer`),
				404: errorResponse("Artefacto o release no encontrado"),
			},
		});
		this.router.get(
			"/:id/artefactos/:artefactoId",
			leer,
			artefactoController.descargar,
		);

		docs.registerPath({
			method: "delete",
			path: "/{id}/artefactos/{artefactoId}",
			tags,
			security,
			summary: "Eliminar un artefacto de un release",
			request: { params: artefactoParamsSchema },
			responses: {
				204: { description: "Artefacto eliminado" },
				...protectedErrorResponses(`${recurso}:actualizar`),
				404: errorResponse("Artefacto o release no encontrado"),
			},
		});
		this.router.delete(
			"/:id/artefactos/:artefactoId",
			actualizar,
			artefactoController.eliminar,
		);
	}
}
