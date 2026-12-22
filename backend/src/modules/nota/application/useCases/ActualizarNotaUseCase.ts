import type { EventBus } from "@/core/shared/domain/events/EventBus";
import { NotaActualizadaEvent } from "../../domain/event/NotaEventos";
import type { NotaRepository } from "../../domain/repository/NotaRepository";
import type { ActualizarNotaDto } from "../dtos/ActualizarNotaDto";
import type { NotaDto } from "../dtos/NotaDto";
import { NotaMapper } from "../mappers/NotaMapper";
import type { HistorialNota } from "../services/HistorialNota";
import type { ProyectosNota } from "../services/ProyectosNota";

/** Quien la ve la edita: su dueño o, si es de proyecto, cualquier miembro. Guarda el estado anterior en el historial. */
export class ActualizarNotaUseCase {
	constructor(
		private readonly notaRepository: NotaRepository,
		private readonly proyectos: ProyectosNota,
		private readonly historial: HistorialNota,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(
		usuarioId: number,
		id: number,
		dto: ActualizarNotaDto,
	): Promise<NotaDto> {
		const nota = await this.proyectos.buscarVisible(usuarioId, id);
		// Antes de cambiarla: si algo falla después, sobra una versión pero no se pierde nada.
		await this.historial.antesDeCambiar(nota, dto);
		nota.actualizar(dto);
		await this.proyectos.validarReferencias(nota);
		const actualizada = await this.notaRepository.actualizar(nota);
		await this.eventBus.publish(
			new NotaActualizadaEvent({
				notaId: actualizada.getId(),
				usuarioId: actualizada.getUsuarioId(),
				organizacionId: actualizada.getProyecto()?.organizacionId ?? null,
			}),
		);
		return NotaMapper.toDto(actualizada);
	}
}
