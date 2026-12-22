import type { EventBus } from "@/core/shared/domain/events/EventBus";
import {
	datosEventoRecordatorio,
	RecordatorioEliminadoEvent,
} from "../../domain/event/RecordatorioEventos";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class EliminarRecordatorioUseCase {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly acceso: AccesoRecordatorio,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(usuarioId: number, recordatorioId: number): Promise<void> {
		const recordatorio = await this.acceso.exigirGestion(
			usuarioId,
			recordatorioId,
		);
		await this.repo.eliminarLogico(recordatorioId);
		await this.eventBus.publish(
			new RecordatorioEliminadoEvent(datosEventoRecordatorio(recordatorio)),
		);
	}
}
