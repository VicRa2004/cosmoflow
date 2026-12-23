import { ContextoNoEncontradoError } from "../../domain/error/ContextoNoEncontradoError";
import { TareaNoEncontradaError } from "../../domain/error/TareaNoEncontradaError";
import type { TareaRepository } from "../../domain/repository/TareaRepository";
import type { DestinoTarea, PrioridadTarea } from "../../domain/Tarea";
import type { TareasTicket } from "../../domain/TareasTicket";
import { buscarTareaVisible } from "../useCases/buscarTareaVisible";
import type { CrearTareaUseCase } from "../useCases/CrearTareaUseCase";
import type { ContextosTarea } from "./ContextosTarea";

export class TareasTicketService implements TareasTicket {
	constructor(
		private readonly repo: TareaRepository,
		private readonly contextos: ContextosTarea,
		private readonly crearTarea: CrearTareaUseCase,
	) {}

	async ver(usuarioId: number, id: number) {
		try {
			const { tarea, contexto } = await buscarTareaVisible(
				this.repo,
				this.contextos,
				usuarioId,
				id,
			);
			const { titulo, estado } = tarea.getDatos();
			return {
				id,
				titulo,
				estado,
				organizacionId: contexto?.organizacionId ?? null,
			};
		} catch (error) {
			if (error instanceof TareaNoEncontradaError) return null;
			throw error;
		}
	}

	async crear(
		usuarioId: number,
		organizacionId: number,
		destino: DestinoTarea,
		datos: { titulo: string; contenido: string; prioridad: PrioridadTarea },
	) {
		const contexto = await this.contextos.exigirCrear(usuarioId, destino);
		if (contexto.organizacionId !== organizacionId) {
			throw new ContextoNoEncontradoError();
		}
		const tarea = await this.crearTarea.ejecutar(usuarioId, {
			...datos,
			...destino,
		});
		return tarea.id;
	}
}
