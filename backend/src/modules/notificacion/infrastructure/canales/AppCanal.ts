import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type {
	Aviso,
	CanalNotificacion,
	Destinatario,
	ResultadoEnvioCanal,
} from "../../domain/CanalNotificacion";
import { NotificacionCreadaEvent } from "../../domain/event/NotificacionEventos";
import type { BandejaNotificacionRepository } from "../../domain/repository/BandejaNotificacionRepository";

/** Guarda el aviso en la bandeja del usuario para mostrarlo en la campana (#51). */
export class AppCanal implements CanalNotificacion {
	readonly canal = "app" as const;

	constructor(
		private readonly bandeja: BandejaNotificacionRepository,
		private readonly eventBus: EventBus,
	) {}

	async enviar(
		destinatario: Destinatario,
		aviso: Aviso,
	): Promise<ResultadoEnvioCanal> {
		const notificacionId = await this.bandeja.crear({
			usuarioId: destinatario.usuarioId,
			asunto: aviso.asunto,
			texto: aviso.texto,
			enlace: aviso.enlace,
			tipo: aviso.destino?.tipo ?? null,
			recursoId: aviso.destino?.id ?? null,
			evento: aviso.evento ?? null,
			actorId: aviso.actorId ?? null,
		});
		await this.eventBus.publish(
			new NotificacionCreadaEvent({
				notificacionId,
				usuarioId: destinatario.usuarioId,
			}),
		);
		return { notificacionId };
	}
}
