import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { CanalCambios } from "../../domain/Cambios";

const EVENTOS_NOTIFICACION = [
	"notificacion.creada",
	"notificacion.leida",
	"notificacion.todasLeidas",
];

/** Cada cambio en la bandeja de notificaciones avisa solo a su dueño. */
export class DifundirCambiosNotificaciones {
	constructor(
		private readonly eventBus: EventBus,
		private readonly canal: CanalCambios,
	) {}

	suscribir(): void {
		for (const nombre of EVENTOS_NOTIFICACION) {
			this.eventBus.subscribe(nombre, async (event) => {
				const { usuarioId } = event.data as { usuarioId: number };
				this.canal.enviar([usuarioId], { recurso: "notificaciones" });
			});
		}
	}
}
