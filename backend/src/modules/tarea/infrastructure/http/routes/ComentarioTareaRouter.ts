import { OpenAPIHono } from "@hono/zod-openapi";
import { idempotencia } from "@/core/shared/infrastructure/http/idempotencia";
import {
	errorResponse,
	idempotencyKeyHeaderSchema,
	jsonResponse,
	protectedErrorResponses,
} from "@/core/shared/infrastructure/http/openapi";
import type { PermisoGuard } from "@/core/shared/infrastructure/http/permisoGuard";
import type { AuthMiddleware } from "@/modules/auth";
import type { ComentarioTareaController } from "../controllers/ComentarioTareaController";
import {
	comentarioDtoSchema,
	comentarioIdSchema,
	comentarioPaginaSchema,
	comentarioSchema,
	crearComentarioSchema,
	listarComentariosSchema,
	tareaComentariosSchema,
} from "../schemas/comentarioSchemas";
import {
	actividadOrganizacionSchema,
	actividadTareaSchema,
	listarActividadOrganizacionSchema,
	listarActividadSchema,
} from "../schemas/actividadSchemas";

const tags = ["Comentarios e historial de tareas"];
const security = [{ bearerAuth: [] }];
const recurso = "tareas";
const cuerpoCrear = {
	required: true,
	content: { "application/json": { schema: crearComentarioSchema } },
};
const cuerpo = {
	required: true,
	content: { "application/json": { schema: comentarioSchema } },
};

/** Se monta en `/api/tareas` junto a `TareaRouter`. */
export class ComentarioTareaRouter {
	public readonly router = new OpenAPIHono();

	constructor(
		authMiddleware: AuthMiddleware,
		guard: PermisoGuard,
		controller: ComentarioTareaController,
	) {
		const docs = this.router.openAPIRegistry;
		this.router.use("/:id/comentarios/*", authMiddleware.handle);
		this.router.use("/:id/comentarios", authMiddleware.handle);
		this.router.use("/:id/actividad", authMiddleware.handle);
		this.router.use("/actividad", authMiddleware.handle);

		// Antes que `GET /:id` de TareaRouter, que se monta después.
		docs.registerPath({
			method: "get",
			path: "/actividad",
			tags,
			security,
			summary:
				"Actividad reciente de una organización (lo más reciente primero)",
			description:
				"El historial de todas las tareas de la organización que el usuario ve (las de sus equipos y proyectos incluidas), con el título de cada una en `tareas`. Pagina por cursor como `/{id}/actividad`.",
			request: { query: listarActividadOrganizacionSchema },
			responses: {
				200: jsonResponse(actividadOrganizacionSchema, "Actividad"),
				400: errorResponse("Parámetros inválidos"),
				...protectedErrorResponses(`${recurso}:leer`),
				404: errorResponse("Organización no encontrada"),
			},
		});
		this.router.get(
			"/actividad",
			guard.handle(recurso, "leer"),
			controller.actividadOrganizacion,
		);

		docs.registerPath({
			method: "get",
			path: "/{id}/actividad",
			tags,
			security,
			summary: "Historial de una tarea (lo más reciente primero)",
			description:
				"Creación, cambios de título, prioridad, fechas o estado, responsables, movimientos, papelera y comentarios. Pagina por cursor: `antesDe` = id de la última entrada recibida.",
			request: { params: tareaComentariosSchema, query: listarActividadSchema },
			responses: {
				200: jsonResponse(actividadTareaSchema, "Historial"),
				...protectedErrorResponses(`${recurso}:leer`),
				404: errorResponse("Tarea no encontrada"),
			},
		});
		this.router.get(
			"/:id/actividad",
			guard.handle(recurso, "leer"),
			controller.actividad,
		);

		docs.registerPath({
			method: "get",
			path: "/{id}/comentarios",
			tags,
			security,
			summary: "Comentarios de una tarea (los más antiguos primero)",
			request: {
				params: tareaComentariosSchema,
				query: listarComentariosSchema,
			},
			responses: {
				200: jsonResponse(comentarioPaginaSchema, "Lista paginada"),
				...protectedErrorResponses(`${recurso}:leer`),
				404: errorResponse("Tarea no encontrada"),
			},
		});
		this.router.get(
			"/:id/comentarios",
			guard.handle(recurso, "leer"),
			controller.obtenerTodos,
		);

		docs.registerPath({
			method: "post",
			path: "/{id}/comentarios",
			tags,
			security,
			summary: "Comentar una tarea o responder a un comentario",
			description:
				"Cualquiera que vea la tarea. Avisa a los mencionados, al autor del comentario respondido y a sus responsables y creador.",
			request: {
				params: tareaComentariosSchema,
				headers: idempotencyKeyHeaderSchema,
				body: cuerpoCrear,
			},
			responses: {
				201: jsonResponse(comentarioDtoSchema, "Comentario creado"),
				400: errorResponse("Datos inválidos"),
				...protectedErrorResponses(`${recurso}:leer`),
				404: errorResponse("Tarea o comentario padre no encontrado"),
				409: errorResponse("La petición idempotente original sigue en curso"),
			},
		});
		this.router.post(
			"/:id/comentarios",
			guard.handle(recurso, "leer"),
			idempotencia,
			controller.crear,
		);

		docs.registerPath({
			method: "put",
			path: "/{id}/comentarios/{comentarioId}",
			tags,
			security,
			summary: "Editar un comentario propio",
			request: { params: comentarioIdSchema, body: cuerpo },
			responses: {
				200: jsonResponse(comentarioDtoSchema, "Comentario editado"),
				400: errorResponse("Datos inválidos"),
				...protectedErrorResponses(`${recurso}:leer`),
				403: errorResponse("No es su autor"),
				404: errorResponse("Tarea o comentario no encontrado"),
			},
		});
		this.router.put(
			"/:id/comentarios/:comentarioId",
			guard.handle(recurso, "leer"),
			controller.actualizar,
		);

		docs.registerPath({
			method: "delete",
			path: "/{id}/comentarios/{comentarioId}",
			tags,
			security,
			summary: "Eliminar un comentario",
			description:
				"Su autor o quien gestiona las tareas de ahí (RN-22); en una personal, su dueño.",
			request: { params: comentarioIdSchema },
			responses: {
				204: { description: "Comentario eliminado" },
				...protectedErrorResponses(`${recurso}:leer`),
				403: errorResponse("Sin permiso para eliminarlo"),
				404: errorResponse("Tarea o comentario no encontrado"),
			},
		});
		this.router.delete(
			"/:id/comentarios/:comentarioId",
			guard.handle(recurso, "leer"),
			controller.eliminar,
		);
	}
}
