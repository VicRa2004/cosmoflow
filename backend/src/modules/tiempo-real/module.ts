import type { AppModule } from "@/core/shared/infrastructure/di/AppModule";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { AUTH_TOKENS } from "@/modules/auth";
import { DifundirCambiosNotas } from "./application/subscribers/DifundirCambiosNotas";
import { DifundirCambiosNotificaciones } from "./application/subscribers/DifundirCambiosNotificaciones";
import { DifundirCambiosRecordatorios } from "./application/subscribers/DifundirCambiosRecordatorios";
import { DifundirCambiosTareas } from "./application/subscribers/DifundirCambiosTareas";
import { CanalCambiosMemoria } from "./infrastructure/CanalCambiosMemoria";
import { EventosRouter } from "./infrastructure/http/EventosRouter";
import { PrismaDestinatariosRepository } from "./infrastructure/repository/PrismaDestinatariosRepository";

/** Avisa por SSE (`/api/eventos`) cuando cambian tareas, notificaciones, notas o recordatorios. */
export const tiempoRealModule: AppModule = {
	mount(app, container) {
		const eventBus = container.get(TOKENS.EventBus);
		const destinatarios = new PrismaDestinatariosRepository();
		const canal = new CanalCambiosMemoria();
		new DifundirCambiosTareas(eventBus, destinatarios, canal).suscribir();
		new DifundirCambiosNotificaciones(eventBus, canal).suscribir();
		new DifundirCambiosNotas(eventBus, destinatarios, canal).suscribir();
		new DifundirCambiosRecordatorios(
			eventBus,
			destinatarios,
			canal,
		).suscribir();
		app.route(
			"/api/eventos",
			new EventosRouter(container.get(AUTH_TOKENS.AuthMiddleware), canal)
				.router,
		);
	},
};
