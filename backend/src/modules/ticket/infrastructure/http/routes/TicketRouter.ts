import { OpenAPIHono, z } from "@hono/zod-openapi";
import type { MiddlewareHandler } from "hono";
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
import type { ExtrasTicketController } from "../controllers/ExtrasTicketController";
import type { TicketController } from "../controllers/TicketController";
import {
	actualizarTicketSchema,
	archivoTicketDtoSchema,
	archivoTicketParamsSchema,
	convertirTicketSchema,
	crearTicketSchema,
	detalleTicketDtoSchema,
	mensajeTicketDtoSchema,
	obtenerTicketsSchema,
	organizacionParamSchema,
	paginaTicketsSchema,
	responderTicketSchema,
	subirArchivoTicketQuerySchema,
	tareaConvertidaSchema,
	tareaTicketParamsSchema,
	ticketDtoSchema,
	ticketParamsSchema,
	vincularTareaSchema,
} from "../schemas/ticketSchemas";

const tags = ["Tickets"];
const security = [{ bearerAuth: [] }];
const json = <T extends z.ZodType>(schema: T) => ({
	required: true,
	content: { "application/json": { schema } },
});

type Ruta = {
	method: "get" | "post" | "put" | "delete";
	/** En sintaxis OpenAPI (`{id}`). */
	path: string;
	summary: string;
	request: Parameters<
		OpenAPIHono["openAPIRegistry"]["registerPath"]
	>[0]["request"];
	exito: Record<
		number,
		ReturnType<typeof jsonResponse> | { description: string }
	>;
};

/**
 * Se monta en `/api/organizaciones/:organizacionId/tickets`. El guard global solo
 * pide lo que tiene cualquier usuario: quién es equipo o cliente, y qué puede, lo
 * decide `AccesoTickets`.
 */
export class TicketRouter {
	public readonly router = new OpenAPIHono();

	constructor(
		authMiddleware: AuthMiddleware,
		guard: PermisoGuard,
		tickets: TicketController,
		extras: ExtrasTicketController,
		maxBytes: number,
	) {
		this.router.use(authMiddleware.handle);
		const leer = guard.handle("organizaciones", "leer");
		const escribir = guard.handle("organizaciones", "actualizar");
		const ticket = { params: ticketParamsSchema };

		this.ruta(
			{
				method: "get",
				path: "/",
				summary:
					"Tickets (los más recientes primero). El cliente solo ve los suyos y se ignoran asignadoAId, sinAsignar y clienteId",
				request: {
					params: organizacionParamSchema,
					query: obtenerTicketsSchema,
				},
				exito: { 200: jsonResponse(paginaTicketsSchema, "Tickets") },
			},
			leer,
			tickets.obtenerTodos,
		);
		this.ruta(
			{
				method: "post",
				path: "/",
				summary:
					"Abrir un ticket (cliente, o equipo con tickets:gestionar en nombre de un cliente)",
				request: {
					params: organizacionParamSchema,
					headers: idempotencyKeyHeaderSchema,
					body: json(crearTicketSchema),
				},
				exito: { 201: jsonResponse(ticketDtoSchema, "Ticket creado") },
			},
			escribir,
			idempotencia,
			tickets.crear,
		);
		this.ruta(
			{
				method: "get",
				path: "/{id}",
				summary:
					"Ticket con sus mensajes. Al cliente no se le envían notas internas, historial, tareas ni asignado",
				request: ticket,
				exito: { 200: jsonResponse(detalleTicketDtoSchema, "Ticket") },
			},
			leer,
			tickets.obtenerUno,
		);
		this.ruta(
			{
				method: "put",
				path: "/{id}",
				summary: "Cambiar estado, prioridad, categoría o asignado (equipo)",
				request: { ...ticket, body: json(actualizarTicketSchema) },
				exito: { 200: jsonResponse(ticketDtoSchema, "Ticket actualizado") },
			},
			escribir,
			tickets.actualizar,
		);
		this.ruta(
			{
				method: "post",
				path: "/{id}/mensajes",
				summary: "Responder, o dejar una nota interna (solo equipo)",
				request: {
					...ticket,
					headers: idempotencyKeyHeaderSchema,
					body: json(responderTicketSchema),
				},
				exito: { 201: jsonResponse(mensajeTicketDtoSchema, "Mensaje") },
			},
			escribir,
			idempotencia,
			tickets.responder,
		);
		this.ruta(
			{
				method: "post",
				path: "/{id}/cerrar",
				summary: "Cerrar el ticket",
				request: ticket,
				exito: { 200: jsonResponse(ticketDtoSchema, "Ticket cerrado") },
			},
			escribir,
			tickets.cerrar,
		);
		this.ruta(
			{
				method: "post",
				path: "/{id}/reabrir",
				summary: "Reabrir (el cliente, hasta 14 días después de resolverse)",
				request: ticket,
				exito: { 200: jsonResponse(ticketDtoSchema, "Ticket reabierto") },
			},
			escribir,
			tickets.reabrir,
		);

		this.ruta(
			{
				method: "get",
				path: "/{id}/archivos",
				summary: "Archivos del ticket (el cliente no ve los de notas internas)",
				request: ticket,
				exito: {
					200: jsonResponse(z.array(archivoTicketDtoSchema), "Archivos"),
				},
			},
			leer,
			extras.listarArchivos,
		);
		this.ruta(
			{
				method: "post",
				path: "/{id}/archivos",
				summary:
					"Adjuntar al ticket o, con mensajeId, a un mensaje (multipart, campo «archivo»)",
				request: {
					...ticket,
					query: subirArchivoTicketQuerySchema,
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
				exito: {
					201: jsonResponse(archivoTicketDtoSchema, "Archivo adjuntado"),
				},
			},
			escribir,
			bodyLimit({
				maxSize: maxBytes + 64 * 1024,
				onError: (c) =>
					c.json({ error: "El archivo es demasiado grande" }, 413),
			}),
			extras.subirArchivo,
		);
		this.ruta(
			{
				method: "get",
				path: "/{id}/archivos/{archivoId}",
				summary: "Descargar un archivo del ticket",
				request: { params: archivoTicketParamsSchema },
				exito: { 200: { description: "Contenido del archivo" } },
			},
			leer,
			extras.descargarArchivo,
		);
		this.ruta(
			{
				method: "delete",
				path: "/{id}/archivos/{archivoId}",
				summary: "Quitar un archivo (el cliente, solo los suyos)",
				request: { params: archivoTicketParamsSchema },
				exito: { 204: { description: "Archivo eliminado" } },
			},
			escribir,
			extras.eliminarArchivo,
		);

		this.ruta(
			{
				method: "post",
				path: "/{id}/tareas",
				summary: "Vincular una tarea existente de la organización (equipo)",
				request: { ...ticket, body: json(vincularTareaSchema) },
				exito: { 204: { description: "Tarea vinculada" } },
			},
			escribir,
			guard.handle("tareas", "leer"),
			extras.vincular,
		);
		this.ruta(
			{
				method: "post",
				path: "/{id}/tareas/convertir",
				summary:
					"Convertir en tarea (en el proyecto del ticket; sin proyecto, indicar destino)",
				request: { ...ticket, body: json(convertirTicketSchema) },
				exito: {
					201: jsonResponse(tareaConvertidaSchema, "Tarea creada y vinculada"),
				},
			},
			escribir,
			guard.handle("tareas", "crear"),
			extras.convertir,
		);
		this.ruta(
			{
				method: "delete",
				path: "/{id}/tareas/{tareaId}",
				summary: "Desvincular una tarea (equipo)",
				request: { params: tareaTicketParamsSchema },
				exito: { 204: { description: "Tarea desvinculada" } },
			},
			escribir,
			guard.handle("tareas", "leer"),
			extras.desvincular,
		);
	}

	private ruta(
		{ method, path, summary, request, exito }: Ruta,
		...handlers: MiddlewareHandler[]
	) {
		this.router.openAPIRegistry.registerPath({
			method,
			path,
			tags,
			security,
			summary,
			request,
			responses: {
				...exito,
				400: errorResponse("Datos inválidos"),
				...protectedErrorResponses("tickets"),
				404: errorResponse("No existe o no es tuyo"),
				409: errorResponse("No se puede en el estado actual del ticket"),
			},
		});
		this.router.on([method], [path.replace(/\{(\w+)\}/g, ":$1")], ...handlers);
	}
}
