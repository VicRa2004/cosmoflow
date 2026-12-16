import type { Almacenamiento } from "@/core/shared/domain/Almacenamiento";
import { ArtefactoNoEncontradoError } from "../../domain/error/ArtefactoNoEncontradoError";
import { ReleaseNoEncontradoError } from "../../domain/error/ReleaseNoEncontradoError";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import type { AmbitoRelease } from "../dtos/ReleaseDto";
import type { AccesoProyectoRelease } from "./verificarAccesoProyecto";

export class DescargarArtefactoUseCase {
	constructor(
		private readonly repo: ReleaseRepository,
		private readonly almacenamiento: Almacenamiento,
		private readonly acceso: AccesoProyectoRelease,
	) {}

	async ejecutar(
		ambito: AmbitoRelease,
		releaseId: number,
		artefactoId: number,
	): Promise<{ datos: Uint8Array<ArrayBuffer>; tipo: string; nombre: string }> {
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

		const datos = await this.almacenamiento.obtener(artefacto.clave);
		if (!datos) throw new ArtefactoNoEncontradoError();

		return { datos, tipo: artefacto.tipo, nombre: artefacto.nombre };
	}
}
