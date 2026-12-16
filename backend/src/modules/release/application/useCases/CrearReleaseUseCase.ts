import { ReleaseDuplicadoError } from "../../domain/error/ReleaseDuplicadoError";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import type {
	AmbitoRelease,
	CrearReleaseDto,
	ReleaseDto,
} from "../dtos/ReleaseDto";
import { ReleaseMapper } from "../mappers/ReleaseMapper";
import type { AccesoProyectoRelease } from "./verificarAccesoProyecto";

export class CrearReleaseUseCase {
	constructor(
		private readonly repo: ReleaseRepository,
		private readonly acceso: AccesoProyectoRelease,
	) {}

	async ejecutar(
		ambito: AmbitoRelease,
		dto: CrearReleaseDto,
	): Promise<ReleaseDto> {
		await this.acceso.exigir(ambito);
		const existente = await this.repo.buscarPorVersion(
			ambito.proyectoId,
			dto.version,
		);
		if (existente) throw new ReleaseDuplicadoError(dto.version);

		const release = await this.repo.crear({
			organizacionId: ambito.organizacionId,
			proyectoId: ambito.proyectoId,
			creadoPorId: ambito.usuarioId,
			version: dto.version,
			titulo: dto.titulo,
			notas: dto.notas,
			estado: dto.estado,
			publicadoEn: dto.estado === "publicado" ? new Date() : null,
		});
		return ReleaseMapper.toDto(release);
	}
}
