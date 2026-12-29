import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";
import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type {
	NotificacionRepository,
	TicketNotificable,
} from "../../domain/repository/NotificacionRepository";
import type { Notificador } from "../services/Notificador";

interface TicketCreadoData {
	ticketId: number;
	organizacionId: number;
	numero: number;
	proyectoId: number | null;
	creadoPorId: number;
	actorTipo: "equipo" | "cliente";
}

interface TicketAsignadoData {
	ticketId: number;
	organizacionId: number;
	asignadoAId: number;
	anteriorId: number | null;
}

interface TicketRespondidoData {
	ticketId: number;
	organizacionId: number;
	mensajeId: number;
	autorId: number;
	autorTipo: "equipo" | "cliente";
	interno: boolean;
	estadoAnterior: string;
}

interface TicketEstadoCambiadoData {
	ticketId: number;
	organizacionId?: number;
	anterior: string;
	nuevo: string;
}

const terminado = (estado: string) =>
	estado === "resuelto" || estado === "cerrado";

/**
 * Avisos de soporte (#426):
 * - Staff: ticket nuevo en sus proyectos, asignación, respuesta del cliente y reapertura.
 * - Cliente: respuesta pública y paso a resuelto/cerrado, sin datos internos ni notas.
 */
export class NotificarTickets {
	constructor(
		private readonly eventBus: EventBus,
		private readonly repo: NotificacionRepository,
		private readonly notificador: Notificador,
		private readonly appUrl: string,
	) {}

	public suscribir(): void {
		this.eventBus.subscribe("ticket.creado", (event) => this.onCreado(event));
		this.eventBus.subscribe("ticket.asignado", (event) =>
			this.onAsignado(event),
		);
		this.eventBus.subscribe("ticket.respondido", (event) =>
			this.onRespondido(event),
		);
		this.eventBus.subscribe("ticket.estadoCambiado", (event) =>
			this.onEstadoCambiado(event),
		);
	}

	private async onCreado(event: DomainEvent): Promise<void> {
		const { ticketId } = event.data as TicketCreadoData;
		const ticket = await this.repo.ticket(ticketId);
		if (!ticket) return;
		const usuarioIds = await this.repo.staffTickets(
			ticket.organizacionId,
			ticket.proyectoId,
		);
		await this.notificador.notificar({
			evento: "ticketNuevo",
			usuarioIds,
			organizacionId: ticket.organizacionId,
			actorId: event.meta?.usuarioId,
			clave: this.clave(event, ticketId),
			aviso: {
				asunto: `Nuevo ticket #${ticket.numero}: ${ticket.titulo}`,
				texto: `Se abrió el ticket #${ticket.numero} «${ticket.titulo}».`,
				enlace: this.enlace(ticket.organizacionId, ticket.id),
				destino: { tipo: "ticket", id: ticket.id },
			},
		});
	}

	private async onAsignado(event: DomainEvent): Promise<void> {
		const { ticketId, asignadoAId } = event.data as TicketAsignadoData;
		const ticket = await this.repo.ticket(ticketId);
		if (!ticket) return;
		if (
			!(await this.repo.tienePermisoTickets(asignadoAId, ticket.organizacionId))
		) {
			return;
		}
		await this.notificador.notificar({
			evento: "ticketAsignado",
			usuarioIds: [asignadoAId],
			organizacionId: ticket.organizacionId,
			actorId: event.meta?.usuarioId,
			clave: `${this.clave(event, ticketId)}:${asignadoAId}`,
			aviso: {
				asunto: `Te asignaron el ticket #${ticket.numero}: ${ticket.titulo}`,
				texto: `Ahora estás asignado al ticket #${ticket.numero} «${ticket.titulo}».`,
				enlace: this.enlace(ticket.organizacionId, ticket.id),
				destino: { tipo: "ticket", id: ticket.id },
			},
		});
	}

	private async onRespondido(event: DomainEvent): Promise<void> {
		const { ticketId, mensajeId, autorId, autorTipo, interno, estadoAnterior } =
			event.data as TicketRespondidoData;
		// Doble defensa: las notas internas nunca notifican.
		if (interno) return;
		const mensaje = await this.repo.mensajeTicket(ticketId, mensajeId);
		if (!mensaje || mensaje.interno) return;

		const ticket = await this.repo.ticket(ticketId);
		if (!ticket) return;

		if (autorTipo === "equipo") {
			await this.notificarCliente({
				evento: "ticketRespuesta",
				ticket,
				actorId: event.meta?.usuarioId ?? autorId,
				clave: `${this.clave(event, ticketId)}:${mensajeId}`,
				asunto: `Nueva respuesta en ticket #${ticket.numero}: ${ticket.titulo}`,
				texto: `El equipo de soporte respondió a tu ticket #${ticket.numero} «${ticket.titulo}».`,
			});
			return;
		}

		const usuarioIds = await this.destinatariosStaffTicket(ticket);
		const texto = terminado(estadoAnterior)
			? `El cliente respondió y reabrió el ticket #${ticket.numero} «${ticket.titulo}».`
			: `El cliente respondió en el ticket #${ticket.numero} «${ticket.titulo}».`;
		await this.notificador.notificar({
			evento: "ticketRespuesta",
			usuarioIds,
			organizacionId: ticket.organizacionId,
			actorId: event.meta?.usuarioId ?? autorId,
			clave: `${this.clave(event, ticketId)}:${mensajeId}`,
			aviso: {
				asunto: `Respuesta del cliente en ticket #${ticket.numero}: ${ticket.titulo}`,
				texto,
				enlace: this.enlace(ticket.organizacionId, ticket.id),
				destino: { tipo: "ticket", id: ticket.id },
			},
		});
	}

	private async onEstadoCambiado(event: DomainEvent): Promise<void> {
		const { ticketId, anterior, nuevo } =
			event.data as TicketEstadoCambiadoData;
		const ticket = await this.repo.ticket(ticketId);
		if (!ticket) return;
		const actorId = event.meta?.usuarioId;

		if (nuevo === "resuelto" || nuevo === "cerrado") {
			const esResuelto = nuevo === "resuelto";
			await this.notificarCliente({
				evento: "ticketEstado",
				ticket,
				actorId,
				clave: `${this.clave(event, ticketId)}:${nuevo}`,
				asunto: esResuelto
					? `Ticket #${ticket.numero} resuelto: ${ticket.titulo}`
					: `Ticket #${ticket.numero} cerrado: ${ticket.titulo}`,
				texto: esResuelto
					? `Tu ticket #${ticket.numero} «${ticket.titulo}» fue marcado como resuelto. Si necesitas más ayuda, puedes responder o reabrirlo.`
					: `Tu ticket #${ticket.numero} «${ticket.titulo}» fue cerrado.`,
			});
			return;
		}

		if (terminado(anterior) && !terminado(nuevo)) {
			const usuarioIds = await this.destinatariosStaffTicket(ticket);
			await this.notificador.notificar({
				evento: "ticketEstado",
				usuarioIds,
				organizacionId: ticket.organizacionId,
				actorId,
				clave: `${this.clave(event, ticketId)}:reabierto`,
				aviso: {
					asunto: `Ticket #${ticket.numero} reabierto: ${ticket.titulo}`,
					texto: `El ticket #${ticket.numero} «${ticket.titulo}» fue reabierto.`,
					enlace: this.enlace(ticket.organizacionId, ticket.id),
					destino: { tipo: "ticket", id: ticket.id },
				},
			});
		}
	}

	private async destinatariosStaffTicket(
		ticket: TicketNotificable,
	): Promise<number[]> {
		if (
			ticket.asignadoAId !== null &&
			(await this.repo.tienePermisoTickets(
				ticket.asignadoAId,
				ticket.organizacionId,
			))
		) {
			return [ticket.asignadoAId];
		}
		return this.repo.staffTickets(ticket.organizacionId, ticket.proyectoId);
	}

	/**
	 * Avisa al cliente solo si sigue activo con acceso al ticket. Sin `actorId` para no
	 * exponer identidades internas y con `organizacionId: null` (solo sus preferencias).
	 */
	private async notificarCliente({
		evento,
		ticket,
		actorId,
		clave,
		asunto,
		texto,
	}: {
		evento: "ticketRespuesta" | "ticketEstado";
		ticket: TicketNotificable;
		actorId?: number;
		clave: string;
		asunto: string;
		texto: string;
	}): Promise<void> {
		if (ticket.creadoPorId === null || ticket.creadoPorId === actorId) return;
		const activo = await this.repo.clienteActivoParaTicket(
			ticket.creadoPorId,
			ticket.organizacionId,
			ticket.proyectoId,
		);
		if (!activo) return;
		await this.notificador.notificar({
			evento,
			usuarioIds: [ticket.creadoPorId],
			organizacionId: null,
			clave,
			aviso: {
				asunto,
				texto,
				enlace: this.enlace(ticket.organizacionId, ticket.id),
				destino: { tipo: "ticket", id: ticket.id },
			},
		});
	}

	private clave(event: DomainEvent, ticketId: number): string {
		return `${event.eventName}:${ticketId}:${new Date(event.occurredOn).toISOString()}`;
	}

	private enlace(organizacionId: number, ticketId: number): string {
		return `${this.appUrl}/organizaciones/${organizacionId}/tickets/${ticketId}`;
	}
}
