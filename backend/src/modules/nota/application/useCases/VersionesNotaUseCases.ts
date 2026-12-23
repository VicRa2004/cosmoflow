import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import { NotaCifradaError } from "../../domain/error/NotaCifradaError";
import { NotaActualizadaEvent } from "../../domain/event/NotaEventos";
import { VersionNotaNoEncontradaError } from "../../domain/error/VersionNotaNoEncontradaError";
import type { NotaRepository } from "../../domain/repository/NotaRepository";
import type {
	NotaVersionRepository,
	VersionNota,
	VersionNotaIndice,
} from "../../domain/repository/NotaVersionRepository";
import type { NotaDto } from "../dtos/NotaDto";
import { NotaMapper } from "../mappers/NotaMapper";
import type { HistorialNota } from "../services/HistorialNota";
import type { ProyectosNota } from "../services/ProyectosNota";

/** Historial de una nota que el usuario ve, la versión más reciente primero. */
export class ObtenerVersionesNotaUseCase {
	constructor(
		private readonly versiones: NotaVersionRepository,
		private readonly proyectos: ProyectosNota,
	) {}

	async ejecutar(usuarioId: number, id: number): Promise<VersionNotaIndice[]> {
		await this.proyectos.buscarVisible(usuarioId, id);
		return this.versiones.listar(id);
	}
}

/** Una versión con su contenido, para verla antes de restaurarla. */
export class ObtenerVersionNotaUseCase {
	constructor(
		private readonly versiones: NotaVersionRepository,
		private readonly proyectos: ProyectosNota,
	) {}

	async ejecutar(
		usuarioId: number,
		id: number,
		versionId: number,
	): Promise<VersionNota> {
		await this.proyectos.buscarVisible(usuarioId, id);
		const version = await this.versiones.buscar(id, versionId);
		if (!version) throw new VersionNotaNoEncontradaError();
		return version;
	}
}

/** Vuelve al título y contenido de una versión; lo que había queda en el historial. */
export class RestaurarVersionNotaUseCase {
	constructor(
		private readonly notaRepository: NotaRepository,
		private readonly versiones: NotaVersionRepository,
		private readonly historial: HistorialNota,
		private readonly proyectos: ProyectosNota,
		private readonly eventBus: EventBus,
		private readonly uow: UnitOfWork,
	) {}

	ejecutar(usuarioId: number, id: number, versionId: number): Promise<NotaDto> {
		return this.uow.ejecutar(async () => {
			await this.notaRepository.bloquear(id);
			const nota = await this.proyectos.buscarVisible(usuarioId, id);
			if (nota.getDatos().sobre) throw new NotaCifradaError();
			const version = await this.versiones.buscar(id, versionId);
			if (!version) throw new VersionNotaNoEncontradaError();
			const cambios = { titulo: version.titulo, contenido: version.contenido };
			await this.historial.antesDeCambiar(nota, cambios, true);
			nota.actualizar(cambios);
			const actualizada = await this.notaRepository.actualizar(nota);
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
