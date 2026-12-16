import { ReleaseNoEncontradoError } from "../../domain/error/ReleaseNoEncontradoError";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import type { AmbitoRelease, ReleaseDto } from "../dtos/ReleaseDto";
import { ReleaseMapper } from "../mappers/ReleaseMapper";
import type { AccesoProyectoRelease } from "./verificarAccesoProyecto";

export class ObtenerReleaseUseCase {
	constructor(
		private readonly repo: ReleaseRepository,
		private readonly acceso: AccesoProyectoRelease,
	) {}

	async ejecutar(ambito: AmbitoRelease, id: number): Promise<ReleaseDto> {
		await this.acceso.exigir(ambito);
		const release = await this.repo.buscarPorId(
			ambito.organizacionId,
			ambito.proyectoId,
			id,
		);
		if (!release) throw new ReleaseNoEncontradoError();
		return ReleaseMapper.toDto(release);
	}
}
