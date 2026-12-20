import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";
import type { Recordatorio } from "../Recordatorio";

export interface DatosEventoRecordatorio {
	recordatorioId: number;
	usuarioId: number;
	organizacionId: number | null;
	paraTodos: boolean;
	destinatarioIds: number[];
}

export function datosEventoRecordatorio(
	recordatorio: Recordatorio,
): DatosEventoRecordatorio {
	const datos = recordatorio.getDatos();
	return {
		recordatorioId: recordatorio.getId(),
		usuarioId: recordatorio.getUsuarioId(),
		organizacionId: datos.organizacionId,
		paraTodos: datos.paraTodos,
		destinatarioIds: datos.destinatarioIds,
	};
}

export class RecordatorioCreadoEvent implements DomainEvent {
	eventName = "recordatorio.creado";
	occurredOn = new Date();

	constructor(public readonly data: DatosEventoRecordatorio) {}
}

export class RecordatorioActualizadoEvent implements DomainEvent {
	eventName = "recordatorio.actualizado";
	occurredOn = new Date();

	constructor(
		public readonly data: DatosEventoRecordatorio & {
			paraTodosAnterior?: boolean;
			destinatarioIdsAnteriores?: number[];
		},
	) {}
}

export class RecordatorioEstadoCambiadoEvent implements DomainEvent {
	eventName = "recordatorio.estadoCambiado";
	occurredOn = new Date();

	constructor(public readonly data: DatosEventoRecordatorio) {}
}

export class RecordatorioEliminadoEvent implements DomainEvent {
	eventName = "recordatorio.eliminado";
	occurredOn = new Date();

	constructor(public readonly data: DatosEventoRecordatorio) {}
}

export class RecordatorioRestauradoEvent implements DomainEvent {
	eventName = "recordatorio.restaurado";
	occurredOn = new Date();

	constructor(public readonly data: DatosEventoRecordatorio) {}
}

export class RecordatorioEliminadoDefinitivoEvent implements DomainEvent {
	eventName = "recordatorio.eliminadoDefinitivo";
	occurredOn = new Date();

	constructor(public readonly data: DatosEventoRecordatorio) {}
}
