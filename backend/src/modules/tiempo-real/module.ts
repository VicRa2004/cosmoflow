import type { AppModule } from "@/core/shared/infrastructure/di/AppModule";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { AUTH_TOKENS } from "@/modules/auth";
import { DifundirCambiosTareas } from "./application/subscribers/DifundirCambiosTareas";
import { CanalCambiosMemoria } from "./infrastructure/CanalCambiosMemoria";
import { EventosRouter } from "./infrastructure/http/EventosRouter";
import { PrismaDestinatariosRepository } from "./infrastructure/repository/PrismaDestinatariosRepository";

/** Avisa por SSE (`/api/eventos`) a quien tiene la web abierta cuando cambian sus tareas. */
export const tiempoRealModule: AppModule = {
	mount(app, container) {
		const canal = new CanalCambiosMemoria();
		new DifundirCambiosTareas(
			container.get(TOKENS.EventBus),
			new PrismaDestinatariosRepository(),
			canal,
		).suscribir();
		app.route(
			"/api/eventos",
			new EventosRouter(container.get(AUTH_TOKENS.AuthMiddleware), canal)
				.router,
		);
	},
};
