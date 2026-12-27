import { ConflictoVersionError } from "@/core/shared/domain/error/ConflictoVersionError";
import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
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
		private readonly uow: UnitOfWork,
	) {}

	ejecutar(
		usuarioId: number,
		id: number,
		dto: ActualizarNotaDto,
	): Promise<NotaDto> {
		return this.uow.ejecutar(async () => {
			await this.notaRepository.bloquear(id);
			const nota = await this.proyectos.buscarVisible(usuarioId, id);
			const { versionEsperada, ...cambios } = dto;
			if (
				versionEsperada !== undefined &&
				nota.getVersion() !== versionEsperada
			) {
				throw new ConflictoVersionError(
					versionEsperada,
					nota.getVersion(),
					NotaMapper.toDto(nota),
				);
			}
			// Antes de cambiarla: si algo falla después, la transacción deshace la versión.
			await this.historial.antesDeCambiar(nota, cambios);
			nota.actualizar(cambios);
			await this.proyectos.validarReferencias(nota);
			const actualizada = await this.notaRepository.actualizar(nota);
			if (actualizada.getDatos().sobre) await this.historial.borrar(id);
			await this.eventBus.publish(
				new NotaActualizadaEvent({
					notaId: actualizada.getId(),
					usuarioId: actualizada.getUsuarioId(),
					organizacionId: actualizada.getProyecto()?.organizacionId ?? null,
				}),
			);
			return NotaMapper.toDto(actualizada);
		});
	}
}
