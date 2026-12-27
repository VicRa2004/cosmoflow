import type { Paginacion } from "@/core/shared/domain/Paginacion";
import { ContextoNoEncontradoError } from "../../domain/error/ContextoNoEncontradoError";
import type {
	AmbitoTareas,
	TareaRepository,
} from "../../domain/repository/TareaRepository";
import type { ObtenerTareasDto } from "../dtos/ObtenerTareasDto";
import type { TareaDto } from "../dtos/TareaDto";
import { TareaMapper } from "../mappers/TareaMapper";
import type { ContextosTarea } from "../services/ContextosTarea";
import { destinoDe } from "./destinoDe";

/**
 * Las personales, las asignadas, las que asignó, las que debe revisar, o las de una organización, equipo o proyecto
 * del que se es miembro. Ser responsable implica verla (decisión 27).
 */
export class ObtenerTareasUseCase {
	constructor(
		private readonly tareaRepository: TareaRepository,
		private readonly contextos: ContextosTarea,
	) {}

	async ejecutar(
		usuarioId: number,
		{
			asignadas,
			asignadasPorMi,
			porRevisar,
			organizacionId,
			equipoId,
			proyectoId,
			...filtros
		}: ObtenerTareasDto,
	): Promise<Paginacion<TareaDto>> {
		const destino = destinoDe({ organizacionId, equipoId, proyectoId });
		if (destino && !(await this.contextos.de(usuarioId, destino))) {
			throw new ContextoNoEncontradoError();
		}
		const vista: AmbitoTareas | null = asignadas
			? { responsableId: usuarioId, ...(destino && { en: destino }) }
			: asignadasPorMi
				? { asignadorId: usuarioId, ...(destino && { en: destino }) }
				: porRevisar
					? { revisorId: usuarioId, ...(destino && { en: destino }) }
					: null;
		const resultado = await this.tareaRepository.buscar(
			vista ?? destino ?? { usuarioId },
			filtros,
		);
		return { ...resultado, datos: resultado.datos.map(TareaMapper.toDto) };
	}
}
