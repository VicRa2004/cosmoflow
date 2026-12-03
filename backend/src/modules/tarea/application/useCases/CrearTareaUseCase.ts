import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import type { TareaRepository } from "../../domain/repository/TareaRepository";
import { Tarea } from "../../domain/Tarea";
import type { CrearTareaDto } from "../dtos/CrearTareaDto";
import type { TareaDto } from "../dtos/TareaDto";
import { TareaMapper } from "../mappers/TareaMapper";
import type { ContextosTarea } from "../services/ContextosTarea";
import { destinoDe } from "./destinoDe";
import { validarTarea } from "./validarTarea";

/** Personal, o en la organización, un equipo o un proyecto respetando RN-22. */
export class CrearTareaUseCase {
	constructor(
		private readonly tareaRepository: TareaRepository,
		private readonly contextos: ContextosTarea,
		private readonly eventBus: EventBus,
		private readonly uow: UnitOfWork,
	) {}

	async ejecutar(usuarioId: number, dto: CrearTareaDto): Promise<TareaDto> {
		const {
			organizacionId,
			equipoId,
			proyectoId,
			responsableIds,
			subtareas,
			estado,
			dependeDeId,
			dependeDeIds,
			...campos
		} = dto;
		const destino = destinoDe({ organizacionId, equipoId, proyectoId });
		const contexto = destino
			? await this.contextos.exigirCrear(usuarioId, destino)
			: null;
		const tarea = Tarea.crear(
			usuarioId,
			{
				...campos,
				dependeDeIds:
					dependeDeIds ?? (dependeDeId != null ? [dependeDeId] : []),
				...(subtareas !== undefined && {
					subtareas: subtareas.map((sub) => ({
						titulo: sub.titulo,
						completada: sub.completada ?? false,
					})),
				}),
			},
			destino && contexto
				? { organizacionId: contexto.organizacionId, ...destino }
				: undefined,
		);
		if (responsableIds) tarea.asignar(responsableIds, usuarioId);
		// Ya con sus responsables: decide si completarla al crearla pasa por revisión.
		tarea.actualizar({ estado: tarea.estadoPedidoPor(estado, usuarioId) });
		tarea.mencionar(contexto?.miembroIds ?? []);
		await validarTarea(this.tareaRepository, tarea, contexto);
		// Tarea y evento en la misma transacción: con el outbox, o ambos o ninguno.
		const creada = await this.uow.ejecutar(async () => {
			const creada = await this.tareaRepository.crear(tarea);
			creada.agregarEventoCreada();
			await this.eventBus.publishAll(creada.pullDomainEvents());
			return creada;
		});
		return TareaMapper.toDto(creada);
	}
}
