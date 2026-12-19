import type { EventBus } from "@/core/shared/domain/events/EventBus";
import { CarpetaNotaCambiadaEvent } from "../../domain/event/NotaEventos";
import type { CarpetaNotaRepository } from "../../domain/repository/CarpetaNotaRepository";
import type { CarpetasNota } from "../services/CarpetasNota";

/** Su contenido (notas y subcarpetas) sube a la carpeta padre. */
export class EliminarCarpetaUseCase {
	constructor(
		private readonly carpetaRepository: CarpetaNotaRepository,
		private readonly carpetas: CarpetasNota,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(usuarioId: number, id: number): Promise<void> {
		const carpeta = await this.carpetas.buscarVisible(usuarioId, id);
		await this.carpetaRepository.eliminar(id);
		await this.eventBus.publish(
			new CarpetaNotaCambiadaEvent({
				carpetaId: carpeta.getId(),
				usuarioId: carpeta.getUsuarioId(),
				organizacionId: carpeta.getProyecto()?.organizacionId ?? null,
			}),
		);
	}
}
