import type { EventBus } from "@/core/shared/domain/events/EventBus";
import { NotificacionesLeidasEvent } from "../../domain/event/NotificacionEventos";
import type { BandejaNotificacionRepository } from "../../domain/repository/BandejaNotificacionRepository";

export class MarcarTodasNotificacionesLeidasUseCase {
	constructor(
		private readonly bandeja: BandejaNotificacionRepository,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(usuarioId: number): Promise<void> {
		const marcadas = await this.bandeja.marcarTodasLeidas(usuarioId);
		if (marcadas > 0) {
			await this.eventBus.publish(new NotificacionesLeidasEvent({ usuarioId }));
		}
	}
}
