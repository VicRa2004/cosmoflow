import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";
import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { Notificador } from "../services/Notificador";

interface RecordatorioDisparado {
	recordatorioId: number;
	ocurrenciaIso: string;
	titulo: string;
	descripcion: string;
	organizacionId: number | null;
	usuarioIds: number[];
}

/**
 * Envía el aviso de un recordatorio disparado al dueño o a los destinatarios de la organización.
 * No pasa `actorId` para que el creador también reciba la notificación si corresponde.
 */
export class NotificarRecordatorios {
	constructor(
		private readonly eventBus: EventBus,
		private readonly notificador: Notificador,
		private readonly appUrl: string,
	) {}

	public suscribir(): void {
		this.eventBus.subscribe("recordatorio.disparado", (event) =>
			this.onDisparado(event),
		);
	}

	private async onDisparado(event: DomainEvent): Promise<void> {
		const {
			recordatorioId,
			ocurrenciaIso,
			titulo,
			descripcion,
			organizacionId,
			usuarioIds,
		} = event.data as RecordatorioDisparado;

		await this.notificador.notificar({
			evento: "recordatorio",
			organizacionId,
			usuarioIds,
			clave: `recordatorio:${recordatorioId}:${ocurrenciaIso}`,
			aviso: {
				asunto: `Recordatorio: ${titulo}`,
				texto: descripcion || `Es hora de: «${titulo}».`,
				enlace: `${this.appUrl}/recordatorios`,
				destino: { tipo: "recordatorio", id: recordatorioId },
			},
		});
	}
}
