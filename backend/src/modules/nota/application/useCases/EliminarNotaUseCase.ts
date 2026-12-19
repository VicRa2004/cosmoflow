import type { EventBus } from "@/core/shared/domain/events/EventBus";
import { NotaEliminadaEvent } from "../../domain/event/NotaEventos";
import type { NotaRepository } from "../../domain/repository/NotaRepository";
import type { ProyectosNota } from "../services/ProyectosNota";

/** Su dueño o, si es de proyecto, cualquier miembro. */
export class EliminarNotaUseCase {
	constructor(
		private readonly notaRepository: NotaRepository,
		private readonly proyectos: ProyectosNota,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(usuarioId: number, id: number): Promise<void> {
		const nota = await this.proyectos.buscarVisible(usuarioId, id);
		await this.notaRepository.eliminar(id);
		await this.eventBus.publish(
			new NotaEliminadaEvent({
				notaId: nota.getId(),
				usuarioId: nota.getUsuarioId(),
				organizacionId: nota.getProyecto()?.organizacionId ?? null,
			}),
		);
	}
}
