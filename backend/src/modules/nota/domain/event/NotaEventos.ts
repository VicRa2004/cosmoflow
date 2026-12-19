import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";

export interface DatosEventoNota {
	notaId: number;
	usuarioId: number;
	organizacionId: number | null;
}

export class NotaCreadaEvent implements DomainEvent {
	eventName = "nota.creada";
	occurredOn = new Date();

	constructor(public readonly data: DatosEventoNota) {}
}

export class NotaActualizadaEvent implements DomainEvent {
	eventName = "nota.actualizada";
	occurredOn = new Date();

	constructor(
		public readonly data: DatosEventoNota & {
			organizacionAnteriorId?: number | null;
		},
	) {}
}

export class NotaEliminadaEvent implements DomainEvent {
	eventName = "nota.eliminada";
	occurredOn = new Date();

	constructor(public readonly data: DatosEventoNota) {}
}

export class NotaRestauradaEvent implements DomainEvent {
	eventName = "nota.restaurada";
	occurredOn = new Date();

	constructor(public readonly data: DatosEventoNota) {}
}

export class NotaEliminadaDefinitivoEvent implements DomainEvent {
	eventName = "nota.eliminadaDefinitivo";
	occurredOn = new Date();

	constructor(public readonly data: DatosEventoNota) {}
}

export class NotasImportadasEvent implements DomainEvent {
	eventName = "nota.importadas";
	occurredOn = new Date();

	constructor(
		public readonly data: {
			usuarioId: number;
			organizacionId: number | null;
			cantidad: number;
		},
	) {}
}

export class CarpetaNotaCambiadaEvent implements DomainEvent {
	eventName = "nota.carpetaCambiada";
	occurredOn = new Date();

	constructor(
		public readonly data: {
			carpetaId: number;
			usuarioId: number;
			organizacionId: number | null;
		},
	) {}
}

export class NotasDesvinculadasProyectoEvent implements DomainEvent {
	eventName = "nota.movidas";
	occurredOn = new Date();

	constructor(
		public readonly data: {
			organizacionAnteriorId: number;
			usuarioIds: number[];
		},
	) {}
}
