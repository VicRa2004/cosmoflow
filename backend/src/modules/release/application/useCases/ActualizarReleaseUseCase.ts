import { ReleaseDuplicadoError } from "../../domain/error/ReleaseDuplicadoError";
import { ReleaseNoEncontradoError } from "../../domain/error/ReleaseNoEncontradoError";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import type {
	ActualizarReleaseDto,
	AmbitoRelease,
	ReleaseDto,
} from "../dtos/ReleaseDto";
import { ReleaseMapper } from "../mappers/ReleaseMapper";
import type { AccesoProyectoRelease } from "./verificarAccesoProyecto";

export class ActualizarReleaseUseCase {
	constructor(
		private readonly repo: ReleaseRepository,
		private readonly acceso: AccesoProyectoRelease,
	) {}

	async ejecutar(
		ambito: AmbitoRelease,
		id: number,
		dto: ActualizarReleaseDto,
	): Promise<ReleaseDto> {
		await this.acceso.exigir(ambito);
		const actual = await this.repo.buscarPorId(
			ambito.organizacionId,
			ambito.proyectoId,
			id,
		);
		if (!actual) throw new ReleaseNoEncontradoError();

		if (dto.version !== undefined && dto.version !== actual.version) {
			const duplicado = await this.repo.buscarPorVersion(
				ambito.proyectoId,
				dto.version,
			);
			if (duplicado) throw new ReleaseDuplicadoError(dto.version);
		}

		const publicadoEn =
			dto.estado === "publicado" && actual.publicadoEn === null
				? new Date()
				: dto.estado === "borrador"
					? null
					: undefined;

		const actualizado = await this.repo.actualizar(id, {
			...dto,
			...(publicadoEn !== undefined ? { publicadoEn } : {}),
		});
		return ReleaseMapper.toDto(actualizado);
	}
}
