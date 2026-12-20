import type { EventBus } from "@/core/shared/domain/events/EventBus";
import { CarpetaNotaCambiadaEvent } from "../../domain/event/NotaEventos";
import type { CarpetaNotaRepository } from "../../domain/repository/CarpetaNotaRepository";
import type { ActualizarCarpetaDto, CarpetaDto } from "../dtos/CarpetaDto";
import { CarpetaMapper } from "../mappers/CarpetaMapper";
import type { CarpetasNota } from "../services/CarpetasNota";

/** Renombrar, cambiar icono o color, o moverla (`padreId`). */
export class ActualizarCarpetaUseCase {
	constructor(
		private readonly carpetaRepository: CarpetaNotaRepository,
		private readonly carpetas: CarpetasNota,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(
		usuarioId: number,
		id: number,
		dto: ActualizarCarpetaDto,
	): Promise<CarpetaDto> {
		const carpeta = await this.carpetas.buscarVisible(usuarioId, id);
		carpeta.actualizar(dto);
		await this.carpetas.validarPadre(carpeta);
		const actualizada = await this.carpetaRepository.actualizar(carpeta);
		await this.eventBus.publish(
			new CarpetaNotaCambiadaEvent({
				carpetaId: actualizada.getId(),
				usuarioId: actualizada.getUsuarioId(),
				organizacionId: actualizada.getProyecto()?.organizacionId ?? null,
			}),
		);
		return CarpetaMapper.toDto(actualizada);
	}
}
