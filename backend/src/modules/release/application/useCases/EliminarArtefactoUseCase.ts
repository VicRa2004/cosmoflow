import type { Almacenamiento } from "@/core/shared/domain/Almacenamiento";
import { ArtefactoNoEncontradoError } from "../../domain/error/ArtefactoNoEncontradoError";
import { ReleaseNoEncontradoError } from "../../domain/error/ReleaseNoEncontradoError";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import type { AmbitoRelease } from "../dtos/ReleaseDto";
import type { AccesoProyectoRelease } from "./verificarAccesoProyecto";

export class EliminarArtefactoUseCase {
	constructor(
		private readonly repo: ReleaseRepository,
		private readonly almacenamiento: Almacenamiento,
		private readonly acceso: AccesoProyectoRelease,
	) {}

	async ejecutar(
		ambito: AmbitoRelease,
		releaseId: number,
		artefactoId: number,
	): Promise<void> {
		await this.acceso.exigir(ambito);
		const release = await this.repo.buscarPorId(
			ambito.organizacionId,
			ambito.proyectoId,
			releaseId,
		);
		if (!release) throw new ReleaseNoEncontradoError();

		const artefacto = await this.repo.buscarArtefactoPorId(
			releaseId,
			artefactoId,
		);
		if (!artefacto) throw new ArtefactoNoEncontradoError();

		await this.almacenamiento.eliminar(artefacto.clave);
		await this.repo.eliminarArtefacto(artefactoId);
	}
}
