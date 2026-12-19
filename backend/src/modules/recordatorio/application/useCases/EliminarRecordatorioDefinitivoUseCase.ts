import type { EventBus } from "@/core/shared/domain/events/EventBus";
import {
	datosEventoRecordatorio,
	RecordatorioEliminadoDefinitivoEvent,
} from "../../domain/event/RecordatorioEventos";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class EliminarRecordatorioDefinitivoUseCase {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly acceso: AccesoRecordatorio,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(usuarioId: number, recordatorioId: number): Promise<void> {
		const recordatorio = await this.acceso.exigirGestion(
			usuarioId,
			recordatorioId,
			true,
		);
		await this.repo.eliminarDefinitivo(recordatorioId);
		await this.eventBus.publish(
			new RecordatorioEliminadoDefinitivoEvent(
				datosEventoRecordatorio(recordatorio),
			),
		);
	}
}
