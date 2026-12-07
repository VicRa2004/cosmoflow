import type { AccesoOrganizacion } from "@/modules/organizacion";
import type { EquipoRepository } from "../../domain/repository/EquipoRepository";
import type { AmbitoEquipo, EquipoDto } from "../dtos/EquipoDto";
import { EquipoMapper } from "../mappers/EquipoMapper";

/** El admin y `tareas:asignar` ven todos los equipos; los demás, solo los suyos. Filtro opcional por tag (RN-24). */
export class ObtenerEquiposUseCase {
	constructor(
		private readonly equipoRepository: EquipoRepository,
		private readonly acceso: AccesoOrganizacion,
	) {}

	async ejecutar(
		{ usuarioId, organizacionId }: AmbitoEquipo,
		filtro: { tagId?: number },
	): Promise<EquipoDto[]> {
		// El admin (que tiene todos los permisos) y quien reasigna tareas ven todos los equipos.
		const veTodos = (
			await this.acceso.exigir(usuarioId, organizacionId)
		).includes("tareas:asignar");
		const equipos = await this.equipoRepository.buscar(organizacionId, {
			...filtro,
			miembroId: veTodos ? undefined : usuarioId,
		});
		return equipos.map(EquipoMapper.toDto);
	}
}
