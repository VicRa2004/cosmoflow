import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";

export class NotificacionCreadaEvent implements DomainEvent {
	eventName = "notificacion.creada";
	occurredOn = new Date();

	constructor(
		public readonly data: { notificacionId: number; usuarioId: number },
	) {}
}

export class NotificacionLeidaEvent implements DomainEvent {
	eventName = "notificacion.leida";
	occurredOn = new Date();

	constructor(
		public readonly data: { notificacionId: number; usuarioId: number },
	) {}
}

export class NotificacionesLeidasEvent implements DomainEvent {
	eventName = "notificacion.todasLeidas";
	occurredOn = new Date();

	constructor(public readonly data: { usuarioId: number }) {}
}
