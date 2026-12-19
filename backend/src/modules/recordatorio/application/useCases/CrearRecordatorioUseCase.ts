import type { EventBus } from "@/core/shared/domain/events/EventBus";
import {
	datosEventoRecordatorio,
	RecordatorioCreadoEvent,
} from "../../domain/event/RecordatorioEventos";
import { Recordatorio } from "../../domain/Recordatorio";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { CrearRecordatorioDto } from "../dtos/CrearRecordatorioDto";
import type { RecordatorioDto } from "../dtos/RecordatorioDto";
import { RecordatorioMapper } from "../mappers/RecordatorioMapper";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class CrearRecordatorioUseCase {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly acceso: AccesoRecordatorio,
		private readonly zonaPorDefecto: string,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(
		usuarioId: number,
		dto: CrearRecordatorioDto,
		ahora: Date = new Date(),
	): Promise<RecordatorioDto> {
		const organizacionId = dto.organizacionId ?? null;
		const paraTodos = dto.paraTodos ?? false;
		const destinatarioIds = dto.destinatarioIds ?? [];

		if (organizacionId !== null) {
			await this.acceso.validarDestinatarios(
				usuarioId,
				organizacionId,
				paraTodos,
				destinatarioIds,
			);
		}

		const recordatorio = Recordatorio.crear(
			usuarioId,
			{
				...dto,
				organizacionId,
				paraTodos,
				destinatarioIds,
				zonaHoraria: dto.zonaHoraria ?? this.zonaPorDefecto,
			},
			ahora,
		);

		const creado = await this.repo.crear(recordatorio);
		await this.eventBus.publish(
			new RecordatorioCreadoEvent(datosEventoRecordatorio(creado)),
		);
		return RecordatorioMapper.toDto(creado, true);
	}
}
