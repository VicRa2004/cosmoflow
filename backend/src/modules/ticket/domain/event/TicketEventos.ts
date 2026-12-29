import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";
import type { EstadoTicket } from "../Ticket";

export class TicketCreadoEvent implements DomainEvent {
	eventName = "ticket.creado";
	occurredOn = new Date();

	constructor(
		public readonly data: {
			ticketId: number;
			organizacionId: number;
			numero: number;
			proyectoId: number | null;
			creadoPorId: number;
			actorTipo: "equipo" | "cliente";
		},
	) {}
}

export class TicketAsignadoEvent implements DomainEvent {
	eventName = "ticket.asignado";
	occurredOn = new Date();

	constructor(
		public readonly data: {
			ticketId: number;
			organizacionId: number;
			asignadoAId: number;
			anteriorId: number | null;
		},
	) {}
}

/** Solo se publica para mensajes públicos (`interno: false`); las notas internas nunca emiten evento. */
export class TicketRespondidoEvent implements DomainEvent {
	eventName = "ticket.respondido";
	occurredOn = new Date();

	constructor(
		public readonly data: {
			ticketId: number;
			organizacionId: number;
			mensajeId: number;
			autorId: number;
			autorTipo: "equipo" | "cliente";
			interno: false;
			estadoAnterior: EstadoTicket;
		},
	) {}
}

export class TicketEstadoCambiadoEvent implements DomainEvent {
	eventName = "ticket.estadoCambiado";
	occurredOn = new Date();

	constructor(
		public readonly data: {
			ticketId: number;
			organizacionId?: number;
			anterior: EstadoTicket;
			nuevo: EstadoTicket;
		},
	) {}
}
