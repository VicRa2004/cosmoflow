import { OpenAPIHono } from "@hono/zod-openapi";
import {
	jsonResponse,
	protectedErrorResponses,
} from "@/core/shared/infrastructure/http/openapi";
import type { PermisoGuard } from "@/core/shared/infrastructure/http/permisoGuard";
import type { AuthMiddleware } from "@/modules/auth";
import type { AccesosClienteController } from "../controllers/AccesosClienteController";
import { accesosClienteSchema } from "../schemas/ticketSchemas";

/** Se monta en `/api/tickets`: lo del usuario, sin organización en la ruta. */
export class AccesosClienteRouter {
	public readonly router = new OpenAPIHono();

	constructor(
		authMiddleware: AuthMiddleware,
		guard: PermisoGuard,
		controller: AccesosClienteController,
	) {
		this.router.openAPIRegistry.registerPath({
			method: "get",
			path: "/accesos",
			tags: ["Tickets"],
			security: [{ bearerAuth: [] }],
			summary:
				"Organizaciones y proyectos donde abrir tickets como cliente, con sus categorías",
			responses: {
				200: jsonResponse(accesosClienteSchema, "Accesos"),
				...protectedErrorResponses("tickets"),
			},
		});
		this.router.get(
			"/accesos",
			authMiddleware.handle,
			guard.handle("organizaciones", "leer"),
			controller.ejecutar,
		);
	}
}
