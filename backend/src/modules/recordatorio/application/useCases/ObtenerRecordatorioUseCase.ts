import type { RecordatorioDto } from "../dtos/RecordatorioDto";
import { RecordatorioMapper } from "../mappers/RecordatorioMapper";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class ObtenerRecordatorioUseCase {
	constructor(private readonly acceso: AccesoRecordatorio) {}

	async ejecutar(
		usuarioId: number,
		recordatorioId: number,
	): Promise<RecordatorioDto> {
		const { recordatorio, puedeEditar } = await this.acceso.exigirLectura(
			usuarioId,
			recordatorioId,
		);
		return RecordatorioMapper.toDto(recordatorio, puedeEditar);
	}
}
