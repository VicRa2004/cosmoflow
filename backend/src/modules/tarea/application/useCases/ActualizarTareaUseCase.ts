import { ConflictoVersionError } from "@/core/shared/domain/error/ConflictoVersionError";
import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import { SinPermisoTareasError } from "../../domain/error/SinPermisoTareasError";
import type { TareaRepository } from "../../domain/repository/TareaRepository";
import type { ActualizarTareaDto } from "../dtos/ActualizarTareaDto";
import type { TareaDto } from "../dtos/TareaDto";
import { TareaMapper } from "../mappers/TareaMapper";
import { type ContextosTarea, puedeAsignar } from "../services/ContextosTarea";
import { buscarTareaVisible } from "./buscarTareaVisible";
import { validarTarea } from "./validarTarea";

/**
 * `dependeDeId` obsoleto (clientes antiguos): reenvían la primera que recibieron, así
 * que solo se aplica si cambia; si no, las demás dependencias se perderían.
 */
function dependenciasCompatibles(
	dependeDeId: number | null | undefined,
	actuales: number[],
): number[] | undefined {
	if (dependeDeId === undefined || dependeDeId === (actuales[0] ?? null)) {
		return undefined;
	}
	return dependeDeId === null ? [] : [dependeDeId];
}

/** Quien la ve la edita; cambiar responsables o revisor exige poder crear tareas ahí (RN-22). */
export class ActualizarTareaUseCase {
	constructor(
		private readonly tareaRepository: TareaRepository,
		private readonly contextos: ContextosTarea,
		private readonly eventBus: EventBus,
		private readonly uow: UnitOfWork,
	) {}

	async ejecutar(
		usuarioId: number,
		id: number,
		dto: ActualizarTareaDto,
	): Promise<TareaDto> {
		const actualizada = await this.uow.ejecutar(async () => {
			await this.tareaRepository.bloquear?.(id);
			const { tarea, contexto } = await buscarTareaVisible(
				this.tareaRepository,
				this.contextos,
				usuarioId,
				id,
			);
			const {
				versionEsperada,
				responsableIds,
				subtareas,
				estado,
				dependeDeId,
				dependeDeIds,
				...campos
			} = dto;
			if (
				versionEsperada !== undefined &&
				tarea.getVersion() !== versionEsperada
			) {
				throw new ConflictoVersionError(
					versionEsperada,
					tarea.getVersion(),
					TareaMapper.toDto(tarea),
				);
			}
			const antes = tarea.getDatos();
			if (responsableIds !== undefined) {
				if (contexto && !puedeAsignar(contexto)) {
					throw new SinPermisoTareasError();
				}
				tarea.asignar(responsableIds, usuarioId);
			}
			// Elegir quién valida es como asignar (RN-22).
			if (
				dto.revisorId !== undefined &&
				dto.revisorId !== antes.revisorId &&
				contexto &&
				!puedeAsignar(contexto)
			) {
				throw new SinPermisoTareasError();
			}
			tarea.actualizar({
				...campos,
				estado: tarea.estadoPedidoPor(estado, usuarioId),
				dependeDeIds:
					dependeDeIds ??
					dependenciasCompatibles(dependeDeId, antes.dependeDeIds),
				...(subtareas !== undefined && {
					subtareas: subtareas.map((sub) => ({
						id: sub.id,
						titulo: sub.titulo,
						completada: sub.completada ?? false,
					})),
				}),
			});
			tarea.mencionar(contexto?.miembroIds ?? []);
			await validarTarea(this.tareaRepository, tarea, contexto, antes);
			const recienCompletada =
				antes.estado !== "completada" &&
				tarea.getDatos().estado === "completada";
			const hoy = new Date().toISOString().slice(0, 10);
			const siguiente = recienCompletada
				? tarea.siguienteOcurrencia(hoy)
				: null;
			const guardada = await this.tareaRepository.actualizar(tarea);
			await this.eventBus.publishAll(tarea.pullDomainEvents());
			if (siguiente) {
				const creada = await this.tareaRepository.crear(siguiente);
				creada.agregarEventoCreada();
				await this.eventBus.publishAll(creada.pullDomainEvents());
			}
			return guardada;
		});
		return TareaMapper.toDto(actualizada);
	}
}
