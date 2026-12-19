import type { EventBus } from "@/core/shared/domain/events/EventBus";
import { NotificacionNoEncontradaError } from "../../domain/error/NotificacionNoEncontradaError";
import { NotificacionLeidaEvent } from "../../domain/event/NotificacionEventos";
import type { BandejaNotificacionRepository } from "../../domain/repository/BandejaNotificacionRepository";

export class MarcarNotificacionLeidaUseCase {
	constructor(
		private readonly bandeja: BandejaNotificacionRepository,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(usuarioId: number, id: number): Promise<void> {
		const marcada = await this.bandeja.marcarLeida(usuarioId, id);
		if (!marcada) throw new NotificacionNoEncontradaError();
		await this.eventBus.publish(
			new NotificacionLeidaEvent({ notificacionId: id, usuarioId }),
		);
	}
}
