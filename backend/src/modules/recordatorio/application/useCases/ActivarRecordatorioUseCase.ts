import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { RecordatorioDto } from "../dtos/RecordatorioDto";
import { RecordatorioMapper } from "../mappers/RecordatorioMapper";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class ActivarRecordatorioUseCase {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly acceso: AccesoRecordatorio,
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
		return RecordatorioMapper.toDto(guardado, true);
	}
}
