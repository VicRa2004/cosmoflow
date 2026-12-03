import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { ActualizarRecordatorioDto } from "../dtos/ActualizarRecordatorioDto";
import type { RecordatorioDto } from "../dtos/RecordatorioDto";
import { RecordatorioMapper } from "../mappers/RecordatorioMapper";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class ActualizarRecordatorioUseCase {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly acceso: AccesoRecordatorio,
	) {}

	async ejecutar(
		usuarioId: number,
		recordatorioId: number,
		dto: ActualizarRecordatorioDto,
		ahora: Date = new Date(),
	): Promise<RecordatorioDto> {
		const recordatorio = await this.acceso.exigirGestion(
			usuarioId,
			recordatorioId,
		);

		const orgId = recordatorio.getOrganizacionId();
		if (
			orgId !== null &&
			(dto.paraTodos !== undefined || dto.destinatarioIds !== undefined)
		) {
			const actuales = recordatorio.getDatos();
			const paraTodos = dto.paraTodos ?? actuales.paraTodos;
			const destinatarioIds = dto.destinatarioIds ?? actuales.destinatarioIds;
			await this.acceso.validarDestinatarios(
				usuarioId,
				orgId,
				paraTodos,
				destinatarioIds,
			);
		}

		recordatorio.actualizar(dto, ahora);
		const guardado = await this.repo.actualizar(recordatorio);
		return RecordatorioMapper.toDto(guardado, true);
	}
}
