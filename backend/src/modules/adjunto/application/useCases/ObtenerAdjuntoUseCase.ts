import type { Almacenamiento } from "@/core/shared/domain/Almacenamiento";
import { AdjuntoNoEncontradoError } from "../../domain/error/AdjuntoNoEncontradoError";
import type { AdjuntoRepository } from "../../domain/repository/AdjuntoRepository";
import type { MiembrosAmbito } from "../services/MiembrosAmbito";

/** Lo ve su dueño y, si está compartido, los miembros de esa organización, equipo o proyecto. */
export class ObtenerAdjuntoUseCase {
	constructor(
		private readonly adjuntoRepository: AdjuntoRepository,
		private readonly almacenamiento: Almacenamiento,
		private readonly miembros: MiembrosAmbito,
	) {}

	async ejecutar(
		usuarioId: number,
		id: number,
	): Promise<{ datos: Uint8Array<ArrayBuffer>; tipo: string }> {
		const adjunto = await this.adjuntoRepository.buscarPorId(id);
		// Los archivos de una tarea, nota o ticket solo se bajan por su ruta, con sus permisos.
		const visible =
			adjunto &&
			!adjunto.tareaId &&
			!adjunto.notaId &&
			!adjunto.ticketId &&
			(adjunto.usuarioId === usuarioId ||
				(await this.miembros.esMiembro(usuarioId, adjunto)));
		const datos = visible
			? await this.almacenamiento.obtener(adjunto.clave)
			: null;
		if (!visible || !datos) {
			throw new AdjuntoNoEncontradoError();
		}
		return { datos, tipo: adjunto.tipo };
	}
}
