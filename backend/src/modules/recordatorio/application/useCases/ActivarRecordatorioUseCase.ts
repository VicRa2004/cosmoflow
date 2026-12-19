import type { EventBus } from "@/core/shared/domain/events/EventBus";
import {
	datosEventoRecordatorio,
	RecordatorioEstadoCambiadoEvent,
} from "../../domain/event/RecordatorioEventos";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { RecordatorioDto } from "../dtos/RecordatorioDto";
import { RecordatorioMapper } from "../mappers/RecordatorioMapper";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class ActivarRecordatorioUseCase {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly acceso: AccesoRecordatorio,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(
		usuarioId: number,
		recordatorioId: number,
		ahora: Date = new Date(),
	): Promise<RecordatorioDto> {
		const recordatorio = await this.acceso.exigirGestion(
			usuarioId,
			recordatorioId,
		);
		recordatorio.activar(ahora);
		const guardado = await this.repo.actualizar(recordatorio);
		await this.eventBus.publish(
			new RecordatorioEstadoCambiadoEvent(datosEventoRecordatorio(guardado)),
		);
		return RecordatorioMapper.toDto(guardado, true);
	}
}
