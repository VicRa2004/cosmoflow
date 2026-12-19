import { OpenAPIHono } from "@hono/zod-openapi";
import { streamSSE } from "hono/streaming";
import { errorResponse } from "@/core/shared/infrastructure/http/openapi";
import type { AuthEnv, AuthMiddleware } from "@/modules/auth";
import type { CanalCambiosMemoria } from "../CanalCambiosMemoria";

/** Por debajo de los timeouts de proxies y navegadores, para que la conexión siga viva. */
const LATIDO_MS = 25_000;

/** Se monta en `/api/eventos`. */
export class EventosRouter {
	public readonly router = new OpenAPIHono<AuthEnv>();

	constructor(authMiddleware: AuthMiddleware, canal: CanalCambiosMemoria) {
		this.router.use(authMiddleware.handle);

		this.router.openAPIRegistry.registerPath({
			method: "get",
			path: "/",
			tags: ["Tiempo real"],
			security: [{ bearerAuth: [] }],
			summary: "Cambios en tiempo real (SSE)",
			description:
				"Stream `text/event-stream` del usuario autenticado. Cada evento `cambio` trae únicamente `{ recurso }` (`tareas`, `notificaciones`, `notas` o `recordatorios`), sin datos; el cliente vuelve a pedir ese recurso con sus permisos. En recursos compartidos (p. ej. tareas de organización o notas de proyecto) el aviso llega a los miembros de la organización. Un comentario cada 25 s mantiene viva la conexión.",
			responses: {
				200: { description: "Stream de eventos" },
				401: errorResponse("No autenticado"),
			},
		});
		this.router.get("/", (c) => {
			// Bun corta a los 10 s sin tráfico; el latido ya mantiene viva la conexión.
			(
				c.env as { timeout?: (req: Request, s: number) => void } | undefined
			)?.timeout?.(c.req.raw, 0);
			const usuarioId = c.get("usuario").id;
			return streamSSE(c, async (stream) => {
				const desconectar = canal.conectar(usuarioId, (cambio) => {
					void stream.writeSSE({
						event: "cambio",
						data: JSON.stringify(cambio),
					});
				});
				stream.onAbort(desconectar);
				while (!stream.aborted) {
					await stream.write(": latido\n\n");
					await stream.sleep(LATIDO_MS);
				}
				desconectar();
			});
		});
	}
}
