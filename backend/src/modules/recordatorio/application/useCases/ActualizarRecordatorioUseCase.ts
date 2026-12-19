import type { EventBus } from "@/core/shared/domain/events/EventBus";
import {
	datosEventoRecordatorio,
	RecordatorioActualizadoEvent,
} from "../../domain/event/RecordatorioEventos";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { ActualizarRecordatorioDto } from "../dtos/ActualizarRecordatorioDto";
import type { RecordatorioDto } from "../dtos/RecordatorioDto";
import { RecordatorioMapper } from "../mappers/RecordatorioMapper";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class ActualizarRecordatorioUseCase {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly acceso: AccesoRecordatorio,
		private readonly eventBus: EventBus,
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
		const previos = recordatorio.getDatos();

		const orgId = recordatorio.getOrganizacionId();
		if (
			orgId !== null &&
			(dto.paraTodos !== undefined || dto.destinatarioIds !== undefined)
		) {
			const paraTodos = dto.paraTodos ?? previos.paraTodos;
			const destinatarioIds = dto.destinatarioIds ?? previos.destinatarioIds;
			await this.acceso.validarDestinatarios(
				usuarioId,
				orgId,
				paraTodos,
				destinatarioIds,
			);
		}

		recordatorio.actualizar(dto, ahora);
		const guardado = await this.repo.actualizar(recordatorio);
		await this.eventBus.publish(
			new RecordatorioActualizadoEvent({
				...datosEventoRecordatorio(guardado),
				paraTodosAnterior: previos.paraTodos,
				destinatarioIdsAnteriores: previos.destinatarioIds,
			}),
		);
		return RecordatorioMapper.toDto(guardado, true);
	}
}
