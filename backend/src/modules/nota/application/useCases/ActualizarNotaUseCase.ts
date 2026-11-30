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
		return NotaMapper.toDto(await this.notaRepository.actualizar(nota));
	}
}
