import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { NotaRepository } from "../../domain/repository/NotaRepository";
import { NotaRestauradaEvent } from "../../domain/event/NotaEventos";
import type { ProyectosNota } from "../services/ProyectosNota";

/** Saca una nota de la papelera: quien podría eliminarla (su dueño o, de proyecto, cualquier miembro). */
export class RestaurarNotaUseCase {
	constructor(
		private readonly notaRepository: NotaRepository,
		private readonly proyectos: ProyectosNota,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(usuarioId: number, id: number): Promise<void> {
		const nota = await this.proyectos.buscarVisible(usuarioId, id, true);
		await this.notaRepository.restaurar(id);
		await this.eventBus.publish(
			new NotaRestauradaEvent({
				notaId: nota.getId(),
				usuarioId: nota.getUsuarioId(),
				organizacionId: nota.getProyecto()?.organizacionId ?? null,
			}),
		);
	}
}
