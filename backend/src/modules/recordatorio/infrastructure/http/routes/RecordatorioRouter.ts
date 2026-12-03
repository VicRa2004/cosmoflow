import { OpenAPIHono } from "@hono/zod-openapi";
import { idempotencia } from "@/core/shared/infrastructure/http/idempotencia";
import {
	errorResponse,
	jsonResponse,
	protectedErrorResponses,
} from "@/core/shared/infrastructure/http/openapi";
import type { PermisoGuard } from "@/core/shared/infrastructure/http/permisoGuard";
import type { AuthMiddleware } from "@/modules/auth";
import type { PapeleraRecordatorioController } from "../controllers/PapeleraRecordatorioController";
import type { RecordatorioController } from "../controllers/RecordatorioController";
import {
	actualizarRecordatorioSchema,
	crearRecordatorioSchema,
	obtenerRecordatoriosSchema,
	papeleraRecordatoriosSchema,
	recordatorioDtoSchema,
	recordatorioIdSchema,
	recordatorioPaginaSchema,
} from "../schemas/recordatorioSchemas";

const tags = ["Recordatorios"];
const security = [{ bearerAuth: [] }];
const recurso = "recordatorios";

export class RecordatorioRouter {
	public readonly router = new OpenAPIHono();

	constructor(
		authMiddleware: AuthMiddleware,
		guard: PermisoGuard,
		controller: RecordatorioController,
		papelera: PapeleraRecordatorioController,
	) {
		const docs = this.router.openAPIRegistry;
		this.router.use(authMiddleware.handle);

		docs.registerPath({
			method: "post",
			path: "/",
			tags,
			security,
			summary: "Crear recordatorio personal o de organización",
			request: {
				body: {
					required: true,
					content: { "application/json": { schema: crearRecordatorioSchema } },
				},
			},
			responses: {
				201: jsonResponse(recordatorioDtoSchema, "Recordatorio creado"),
				400: errorResponse("Validación fallida o destinatarios inválidos"),
				404: errorResponse("Organización no encontrada"),
				...protectedErrorResponses(`${recurso}:crear`),
			},
		});
		this.router.post(
			"/",
			guard.handle(recurso, "crear"),
			idempotencia,
			controller.crear,
		);

		docs.registerPath({
			method: "get",
			path: "/",
			tags,
			security,
			summary: "Listar recordatorios visibles para el usuario",
			request: { query: obtenerRecordatoriosSchema },
			responses: {
				200: jsonResponse(recordatorioPaginaSchema, "Lista paginada"),
				400: errorResponse("Parámetros inválidos"),
				404: errorResponse("Organización no encontrada"),
				...protectedErrorResponses(`${recurso}:leer`),
			},
		});
		this.router.get(
			"/",
			guard.handle(recurso, "leer"),
			controller.obtenerTodos,
		);

		// Papelera antes de `/:id` para que Hono no capture "papelera" como :id.
		docs.registerPath({
			method: "get",
			path: "/papelera",
			tags,
			security,
			summary: "Papelera de recordatorios",
			request: { query: papeleraRecordatoriosSchema },
			responses: {
				200: jsonResponse(recordatorioPaginaSchema, "Lista paginada"),
				400: errorResponse("Parámetros inválidos"),
				...protectedErrorResponses(`${recurso}:leer`),
			},
		});
		this.router.get(
			"/papelera",
			guard.handle(recurso, "leer"),
			papelera.obtenerTodos,
		);

		docs.registerPath({
			method: "post",
			path: "/papelera/{id}/restaurar",
			tags,
			security,
			summary: "Restaurar un recordatorio de la papelera",
			request: { params: recordatorioIdSchema },
			responses: {
				204: { description: "Recordatorio restaurado" },
				...protectedErrorResponses(`${recurso}:eliminar`),
				404: errorResponse("No está en la papelera"),
			},
		});
		this.router.post(
			"/papelera/:id/restaurar",
			guard.handle(recurso, "eliminar"),
			papelera.restaurar,
		);

		docs.registerPath({
			method: "delete",
			path: "/papelera/{id}",
			tags,
			security,
			summary: "Borrar definitivamente un recordatorio de la papelera",
			request: { params: recordatorioIdSchema },
			responses: {
				204: { description: "Recordatorio borrado" },
				...protectedErrorResponses(`${recurso}:eliminar`),
				404: errorResponse("No está en la papelera"),
			},
		});
		this.router.delete(
			"/papelera/:id",
			guard.handle(recurso, "eliminar"),
			papelera.eliminar,
		);

		docs.registerPath({
			method: "get",
			path: "/{id}",
			tags,
			security,
			summary: "Obtener un recordatorio por ID",
			request: { params: recordatorioIdSchema },
			responses: {
				200: jsonResponse(recordatorioDtoSchema, "Recordatorio"),
				404: errorResponse("Recordatorio no encontrado"),
				...protectedErrorResponses(`${recurso}:leer`),
			},
		});
		this.router.get(
			"/:id",
			guard.handle(recurso, "leer"),
			controller.obtenerUno,
		);

		docs.registerPath({
			method: "put",
			path: "/{id}",
			tags,
			security,
			summary: "Actualizar un recordatorio (solo creador o admin en org)",
			request: {
				params: recordatorioIdSchema,
				body: {
					required: true,
					content: {
						"application/json": { schema: actualizarRecordatorioSchema },
					},
				},
			},
			responses: {
				200: jsonResponse(recordatorioDtoSchema, "Recordatorio actualizado"),
				400: errorResponse("Validación fallida"),
				404: errorResponse("Recordatorio no encontrado"),
				...protectedErrorResponses(`${recurso}:actualizar`),
			},
		});
		this.router.put(
			"/:id",
			guard.handle(recurso, "actualizar"),
			controller.actualizar,
		);

		docs.registerPath({
			method: "post",
			path: "/{id}/pausar",
			tags,
			security,
			summary: "Pausar un recordatorio activo",
			request: { params: recordatorioIdSchema },
			responses: {
				200: jsonResponse(recordatorioDtoSchema, "Recordatorio pausado"),
				400: errorResponse("El recordatorio ya está terminado"),
				404: errorResponse("Recordatorio no encontrado"),
				...protectedErrorResponses(`${recurso}:actualizar`),
			},
		});
		this.router.post(
			"/:id/pausar",
			guard.handle(recurso, "actualizar"),
			controller.pausar,
		);

		docs.registerPath({
			method: "post",
			path: "/{id}/activar",
			tags,
			security,
			summary: "Reactivar un recordatorio pausado o terminado",
			request: { params: recordatorioIdSchema },
			responses: {
				200: jsonResponse(recordatorioDtoSchema, "Recordatorio activado"),
				400: errorResponse("Sin ocurrencias futuras válidas"),
				404: errorResponse("Recordatorio no encontrado"),
				...protectedErrorResponses(`${recurso}:actualizar`),
			},
		});
		this.router.post(
			"/:id/activar",
			guard.handle(recurso, "actualizar"),
			controller.activar,
		);

		docs.registerPath({
			method: "delete",
			path: "/{id}",
			tags,
			security,
			summary: "Enviar un recordatorio a la papelera",
			request: { params: recordatorioIdSchema },
			responses: {
				204: { description: "Recordatorio enviado a la papelera" },
				404: errorResponse("Recordatorio no encontrado"),
				...protectedErrorResponses(`${recurso}:eliminar`),
			},
		});
		this.router.delete(
			"/:id",
			guard.handle(recurso, "eliminar"),
			controller.eliminar,
		);
	}
}
