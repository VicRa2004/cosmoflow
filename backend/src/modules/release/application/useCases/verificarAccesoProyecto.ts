import type { AccesoOrganizacion } from "@/modules/organizacion";
import type { TareasProyecto } from "@/modules/proyecto";
import { ReleaseNoEncontradoError } from "../../domain/error/ReleaseNoEncontradoError";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import type { AmbitoRelease } from "../dtos/ReleaseDto";

export interface AccesoProyectoRelease {
	exigir(ambito: AmbitoRelease): Promise<void>;
}

/**
 * Permite operar sobre los releases de un proyecto a sus miembros y a los admins
 * de la organización, devolviendo 404 si el proyecto no existe o no pertenece a ella.
 */
export class VerificadorAccesoProyecto implements AccesoProyectoRelease {
	constructor(
		private readonly tareasProyecto: TareasProyecto,
		private readonly accesoOrg: AccesoOrganizacion,
		private readonly repo: ReleaseRepository,
	) {}

	async exigir({
		usuarioId,
		organizacionId,
		proyectoId,
	}: AmbitoRelease): Promise<void> {
		const ctx = await this.tareasProyecto.contexto(usuarioId, proyectoId);
		if (ctx && ctx.organizacionId === organizacionId) return;

		const esAdmin = await this.accesoOrg.esAdmin(usuarioId, organizacionId);
		if (
			esAdmin &&
			(await this.repo.existeProyecto(organizacionId, proyectoId))
		) {
			return;
		}
		throw new ReleaseNoEncontradoError();
	}
}
