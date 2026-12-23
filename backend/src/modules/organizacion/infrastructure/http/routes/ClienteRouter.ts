import { OpenAPIHono, z } from "@hono/zod-openapi";
import {
	errorResponse,
	jsonResponse,
	protectedErrorResponses,
} from "@/core/shared/infrastructure/http/openapi";
import type { PermisoGuard } from "@/core/shared/infrastructure/http/permisoGuard";
import { rateLimit } from "@/core/shared/infrastructure/http/rateLimit";
import type { AuthMiddleware } from "@/modules/auth";
import type { ClienteController } from "../controllers/ClienteController";
import {
	clienteDtoSchema,
	clienteParamsSchema,
	invitacionDtoSchema,
	invitacionParamsSchema,
	invitarClienteSchema,
	proyectosClienteSchema,
} from "../schemas/invitacionSchemas";
import { organizacionIdSchema } from "../schemas/organizacionSchemas";

const tags = ["Clientes"];
const security = [{ bearerAuth: [] }];
const recurso = "organizaciones";
const errores = {
	...protectedErrorResponses(`${recurso}:actualizar`),
	403: errorResponse("Sin el permiso clientes:invitar"),
};
const json = <T>(schema: T) => ({
	required: true,
	content: { "application/json": { schema } },
});

/** Se monta en `/api/organizaciones`: `/{id}/clientes...`. Permiso `clientes:invitar`. */
export class ClienteRouter {
	public readonly router = new OpenAPIHono();

	constructor(
		authMiddleware: AuthMiddleware,
		guard: PermisoGuard,
		controller: ClienteController,
	) {
		const docs = this.router.openAPIRegistry;
		const limiteCorreos = rateLimit({ windowMs: 60 * 60 * 1000, limit: 30 });
		const permiso = guard.handle(recurso, "actualizar");
		this.router.use("/:id/clientes/*", authMiddleware.handle);

		docs.registerPath({
			method: "get",
			path: "/{id}/clientes",
			tags,
			security,
			summary: "Clientes con sus proyectos",
			request: { params: organizacionIdSchema },
			responses: {
				200: jsonResponse(z.array(clienteDtoSchema), "Clientes"),
				...errores,
				404: errorResponse("Organización no encontrada"),
			},
		});
		this.router.get("/:id/clientes", permiso, controller.obtenerTodos);

		docs.registerPath({
			method: "put",
			path: "/{id}/clientes/{usuarioId}/proyectos",
			tags,
			security,
			summary: "Reemplazar los proyectos de un cliente",
			request: {
				params: clienteParamsSchema,
				body: json(proyectosClienteSchema),
			},
			responses: {
				204: { description: "Proyectos cambiados" },
				400: errorResponse("Validación fallida"),
				...errores,
				404: errorResponse("Organización, cliente o proyecto no encontrados"),
			},
		});
		this.router.put(
			"/:id/clientes/:usuarioId/proyectos",
			permiso,
			controller.cambiarProyectos,
		);

		docs.registerPath({
			method: "delete",
			path: "/{id}/clientes/{usuarioId}",
			tags,
			security,
			summary: "Revocar a un cliente (sus tickets se conservan)",
			request: { params: clienteParamsSchema },
			responses: {
				204: { description: "Ya no es cliente" },
				...errores,
				404: errorResponse("Organización o cliente no encontrados"),
			},
		});
		this.router.delete("/:id/clientes/:usuarioId", permiso, controller.revocar);

		docs.registerPath({
			method: "get",
			path: "/{id}/clientes/invitaciones",
			tags,
			security,
			summary: "Invitaciones de cliente pendientes",
			request: { params: organizacionIdSchema },
			responses: {
				200: jsonResponse(z.array(invitacionDtoSchema), "Pendientes"),
				...errores,
				404: errorResponse("Organización no encontrada"),
			},
		});
		this.router.get(
			"/:id/clientes/invitaciones",
			permiso,
			controller.invitaciones,
		);

		docs.registerPath({
			method: "post",
			path: "/{id}/clientes/invitaciones",
			tags,
			security,
			summary: "Invitar a un cliente a uno o más proyectos",
			request: {
				params: organizacionIdSchema,
				body: json(invitarClienteSchema),
			},
			responses: {
				201: jsonResponse(invitacionDtoSchema, "Invitación enviada"),
				400: errorResponse("Validación fallida"),
				...errores,
				404: errorResponse("Organización o proyecto no encontrados"),
				409: errorResponse("Ya pertenece o ya tiene una invitación pendiente"),
				429: errorResponse("Demasiadas invitaciones; prueba más tarde"),
			},
		});
		this.router.post(
			"/:id/clientes/invitaciones",
			limiteCorreos,
			permiso,
			controller.invitar,
		);

		docs.registerPath({
			method: "post",
			path: "/{id}/clientes/invitaciones/{invitacionId}/reenviar",
			tags,
			security,
			summary: "Reenviar con enlace y caducidad nuevos",
			request: { params: invitacionParamsSchema },
			responses: {
				200: jsonResponse(invitacionDtoSchema, "Invitación reenviada"),
				...errores,
				404: errorResponse("Organización o invitación no encontradas"),
				410: errorResponse("La invitación ya se respondió o se canceló"),
				429: errorResponse("Demasiadas invitaciones; prueba más tarde"),
			},
		});
		this.router.post(
			"/:id/clientes/invitaciones/:invitacionId/reenviar",
			limiteCorreos,
			permiso,
			controller.reenviar,
		);

		docs.registerPath({
			method: "delete",
			path: "/{id}/clientes/invitaciones/{invitacionId}",
			tags,
			security,
			summary: "Cancelar una invitación de cliente",
			request: { params: invitacionParamsSchema },
			responses: {
				204: { description: "Invitación cancelada" },
				...errores,
				404: errorResponse("Organización o invitación no encontradas"),
				410: errorResponse("La invitación ya se respondió o se canceló"),
			},
		});
		this.router.delete(
			"/:id/clientes/invitaciones/:invitacionId",
			permiso,
			controller.cancelar,
		);
	}
}
