import type { EventBus } from "@/core/shared/domain/events/EventBus";
import { NotaEliminadaDefinitivoEvent } from "../../domain/event/NotaEventos";
import type { NotaRepository } from "../../domain/repository/NotaRepository";
import type { ProyectosNota } from "../services/ProyectosNota";

/** Borra del todo una nota de la papelera: quien podría eliminarla (su dueño o, de proyecto, cualquier miembro). */
export class EliminarNotaDefinitivoUseCase {
	constructor(
		private readonly notaRepository: NotaRepository,
		private readonly proyectos: ProyectosNota,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(usuarioId: number, id: number): Promise<void> {
		const nota = await this.proyectos.buscarVisible(usuarioId, id, true);
		await this.notaRepository.eliminarDefinitivo(id);
		await this.eventBus.publish(
			new NotaEliminadaDefinitivoEvent({
				notaId: nota.getId(),
				usuarioId: nota.getUsuarioId(),
				organizacionId: nota.getProyecto()?.organizacionId ?? null,
			}),
		);
	}
}
