import type { EventBus } from "@/core/shared/domain/events/EventBus";
import { NotaCreadaEvent } from "../../domain/event/NotaEventos";
import { Nota } from "../../domain/Nota";
import type { NotaRepository } from "../../domain/repository/NotaRepository";
import type { NotaDto } from "../dtos/NotaDto";
import { NotaMapper } from "../mappers/NotaMapper";
import type { ProyectosNota } from "../services/ProyectosNota";

const SUFIJO_COPIA = " (copia)";
const MAX_TITULO = 255;

/** Clona una nota en la misma carpeta y ámbito, sin fijar. */
export class DuplicarNotaUseCase {
	constructor(
		private readonly notaRepository: NotaRepository,
		private readonly proyectos: ProyectosNota,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(usuarioId: number, id: number): Promise<NotaDto> {
		const original = await this.proyectos.buscarVisible(usuarioId, id);
		const datos = original.getDatos();
		const titulo = `${datos.titulo.slice(0, MAX_TITULO - SUFIJO_COPIA.length)}${SUFIJO_COPIA}`;
		const copia = Nota.crear(
			usuarioId,
			{
				titulo,
				contenido: datos.contenido,
				sobre: datos.sobre,
				color: datos.color,
				isFijada: false,
				tagIds: datos.tagIds,
				carpetaId: datos.carpetaId,
			},
			original.getProyecto(),
		);
		const creada = await this.notaRepository.crear(copia);
		await this.eventBus.publish(
			new NotaCreadaEvent({
				notaId: creada.getId(),
				usuarioId: creada.getUsuarioId(),
				organizacionId: creada.getProyecto()?.organizacionId ?? null,
			}),
		);
		return NotaMapper.toDto(creada);
	}
}
