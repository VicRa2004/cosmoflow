import type { AccesoOrganizacion } from "@/modules/organizacion";
import { EquipoNoEncontradoError } from "../../domain/error/EquipoNoEncontradoError";
import type { EquipoRepository } from "../../domain/repository/EquipoRepository";
import type { AmbitoEquipo, EquipoDto } from "../dtos/EquipoDto";
import { EquipoMapper } from "../mappers/EquipoMapper";
import { buscarEquipo } from "./buscarEquipo";

export class ObtenerEquipoUseCase {
	constructor(
		private readonly equipoRepository: EquipoRepository,
		private readonly acceso: AccesoOrganizacion,
	) {}

	async ejecutar(
		{ usuarioId, organizacionId }: AmbitoEquipo,
		id: number,
	): Promise<EquipoDto> {
		// El admin (que tiene todos los permisos) y quien reasigna tareas ven todos los equipos.
		const veTodos = (
			await this.acceso.exigir(usuarioId, organizacionId)
		).includes("tareas:asignar");
		const equipo = await buscarEquipo(
			this.equipoRepository,
			organizacionId,
			id,
		);
		// Fuera del equipo no existe (404), salvo para quien ve todos.
		if (
			!veTodos &&
			!equipo.getMiembros().some((m) => m.usuarioId === usuarioId)
		)
			throw new EquipoNoEncontradoError();
		return EquipoMapper.toDto(equipo);
	}
}
