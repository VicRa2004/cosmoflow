import { OpenAPIHono, z } from "@hono/zod-openapi";
import {
	errorResponse,
	jsonResponse,
	protectedErrorResponses,
} from "@/core/shared/infrastructure/http/openapi";
import type { PermisoGuard } from "@/core/shared/infrastructure/http/permisoGuard";
import type { AuthMiddleware } from "@/modules/auth";
import type { CategoriaTicketController } from "../controllers/CategoriaTicketController";
import {
	categoriaTicketDtoSchema,
	categoriaTicketParamsSchema,
	categoriaTicketSchema,
	organizacionParamSchema,
} from "../schemas/ticketSchemas";

const tags = ["Tickets"];
const security = [{ bearerAuth: [] }];
const errores = {
	...protectedErrorResponses("tickets"),
	403: errorResponse("Sin el permiso tickets:configurar"),
	404: errorResponse("Organización o categoría no encontradas"),
};
const body = {
	required: true,
	content: { "application/json": { schema: categoriaTicketSchema } },
};

/** Se monta en `/api/organizaciones/:organizacionId/categorias-ticket`. */
export class CategoriaTicketRouter {
	public readonly router = new OpenAPIHono();

	constructor(
		authMiddleware: AuthMiddleware,
		guard: PermisoGuard,
		controller: CategoriaTicketController,
	) {
		this.router.use(authMiddleware.handle);
		const leer = guard.handle("organizaciones", "leer");
		const escribir = guard.handle("organizaciones", "actualizar");
		const docs = this.router.openAPIRegistry;
		const escritura = {
			400: errorResponse("Datos inválidos"),
			409: errorResponse("Ya hay una categoría con ese nombre"),
		};

		docs.registerPath({
			method: "get",
			path: "/",
			tags,
			security,
			summary: "Categorías activas de tickets",
			request: { params: organizacionParamSchema },
			responses: {
				200: jsonResponse(z.array(categoriaTicketDtoSchema), "Categorías"),
				...errores,
			},
		});
		this.router.get("/", leer, controller.obtenerTodos);

		docs.registerPath({
			method: "post",
			path: "/",
			tags,
			security,
			summary: "Crear una categoría",
			request: { params: organizacionParamSchema, body },
			responses: {
				201: jsonResponse(categoriaTicketDtoSchema, "Categoría creada"),
				...escritura,
				...errores,
			},
		});
		this.router.post("/", escribir, controller.crear);

		docs.registerPath({
			method: "put",
			path: "/{id}",
			tags,
			security,
			summary: "Renombrar una categoría",
			request: { params: categoriaTicketParamsSchema, body },
			responses: {
				200: jsonResponse(categoriaTicketDtoSchema, "Categoría renombrada"),
				...escritura,
				...errores,
			},
		});
		this.router.put("/:id", escribir, controller.actualizar);

		docs.registerPath({
			method: "delete",
			path: "/{id}",
			tags,
			security,
			summary: "Borrar una categoría (los tickets que la usan la conservan)",
			request: { params: categoriaTicketParamsSchema },
			responses: { 204: { description: "Categoría borrada" }, ...errores },
		});
		this.router.delete("/:id", escribir, controller.eliminar);
	}
}
