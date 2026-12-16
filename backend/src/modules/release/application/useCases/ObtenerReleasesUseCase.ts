import type { EstadoRelease } from "../../domain/Release";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import type { AmbitoRelease, ReleaseDto } from "../dtos/ReleaseDto";
import { ReleaseMapper } from "../mappers/ReleaseMapper";
import type { AccesoProyectoRelease } from "./verificarAccesoProyecto";

export class ObtenerReleasesUseCase {
	constructor(
		private readonly repo: ReleaseRepository,
		private readonly acceso: AccesoProyectoRelease,
	) {}

	async ejecutar(
		ambito: AmbitoRelease,
		estado?: EstadoRelease,
	): Promise<ReleaseDto[]> {
		await this.acceso.exigir(ambito);
		const releases = await this.repo.buscarPorProyecto(
			ambito.organizacionId,
			ambito.proyectoId,
			estado,
		);
		return releases.map(ReleaseMapper.toDto);
	}
}
