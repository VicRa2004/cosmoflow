import { DIAS_AUTOCIERRE } from "@/modules/ticket";
import type { NotificacionRepository } from "../../domain/repository/NotificacionRepository";
import type { Notificador } from "./Notificador";

/** Días de antelación con los que se avisa antes del cierre automático. */
export const DIAS_AVISO_AUTOCIERRE = 2;

const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Tarea programada: avisa una sola vez al cliente 2 días antes de que su ticket
 * resuelto se cierre automáticamente (clave por ticket y `resueltoEn`).
 */
export class AvisarAutocierreTickets {
	constructor(
		private readonly repo: NotificacionRepository,
		private readonly notificador: Notificador,
		private readonly appUrl: string,
	) {}

	async ejecutar(ahora = new Date()): Promise<void> {
		const resueltoAntesDe = new Date(
			ahora.getTime() - (DIAS_AUTOCIERRE - DIAS_AVISO_AUTOCIERRE) * DIA_MS,
		);
		const resueltoDespuesDe = new Date(
			ahora.getTime() - DIAS_AUTOCIERRE * DIA_MS,
		);

		for (const ticket of await this.repo.ticketsPorAutocerrar(
			resueltoAntesDe,
			resueltoDespuesDe,
		)) {
			const activo = await this.repo.clienteActivoParaTicket(
				ticket.creadoPorId,
				ticket.organizacionId,
				ticket.proyectoId,
			);
			if (!activo) continue;

			await this.notificador.notificar({
				evento: "ticketAutocierre",
				usuarioIds: [ticket.creadoPorId],
				organizacionId: null,
				clave: `ticketAutocierre:${ticket.id}:${ticket.resueltoEn.toISOString()}`,
				aviso: {
					asunto: `Tu ticket #${ticket.numero} se cerrará pronto: ${ticket.titulo}`,
					texto: `Tu ticket #${ticket.numero} «${ticket.titulo}» lleva resuelto varios días y se cerrará automáticamente en ${DIAS_AVISO_AUTOCIERRE} días si no respondes.`,
					enlace: `${this.appUrl}/organizaciones/${ticket.organizacionId}/tickets/${ticket.id}`,
					destino: { tipo: "ticket", id: ticket.id },
				},
			});
		}
	}
}
