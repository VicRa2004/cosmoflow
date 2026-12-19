import { OpenAPIHono } from "@hono/zod-openapi";
import {
	errorResponse,
	jsonResponse,
} from "@/core/shared/infrastructure/http/openapi";
import type { AuthMiddleware } from "@/modules/auth";
import type { PerfilController } from "../controllers/PerfilController";
import {
	actualizarPerfilSchema,
	perfilPropioDtoSchema,
} from "../schemas/perfilSchemas";

const tags = ["Perfil"];
const security = [{ bearerAuth: [] }];
const erroresSesion = {
	401: errorResponse("No autenticado"),
	403: errorResponse("Solo con sesión, no con un token personal"),
};

/** Se monta en `/api/perfil`: datos privados del propio usuario autenticado. */
export class PerfilRouter {
	public readonly router = new OpenAPIHono();

	constructor(authMiddleware: AuthMiddleware, controller: PerfilController) {
		const docs = this.router.openAPIRegistry;
		this.router.use(authMiddleware.handle, authMiddleware.soloSesion);

		docs.registerPath({
			method: "get",
			path: "/",
			tags,
			security,
			summary: "Obtener los datos privados del propio perfil",
			responses: {
				200: jsonResponse(perfilPropioDtoSchema, "Perfil propio"),
				...erroresSesion,
			},
		});
		this.router.get("/", controller.obtener);

		docs.registerPath({
			method: "put",
			path: "/",
			tags,
			security,
			summary: "Actualizar o borrar la fecha de nacimiento propia",
			request: {
				body: {
					required: true,
					content: { "application/json": { schema: actualizarPerfilSchema } },
				},
			},
			responses: {
				200: jsonResponse(perfilPropioDtoSchema, "Perfil propio actualizado"),
				400: errorResponse("Fecha inválida, anterior a 1900 o futura"),
				...erroresSesion,
			},
		});
		this.router.put("/", controller.actualizar);
	}
}
