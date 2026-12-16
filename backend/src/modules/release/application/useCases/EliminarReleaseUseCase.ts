import type { Almacenamiento } from "@/core/shared/domain/Almacenamiento";
import { ReleaseNoEncontradoError } from "../../domain/error/ReleaseNoEncontradoError";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import type { AmbitoRelease } from "../dtos/ReleaseDto";
import type { AccesoProyectoRelease } from "./verificarAccesoProyecto";

export class EliminarReleaseUseCase {
	constructor(
		private readonly repo: ReleaseRepository,
		private readonly almacenamiento: Almacenamiento,
		private readonly acceso: AccesoProyectoRelease,
	) {}

	async ejecutar(ambito: AmbitoRelease, id: number): Promise<void> {
		await this.acceso.exigir(ambito);
		const release = await this.repo.buscarPorId(
			ambito.organizacionId,
			ambito.proyectoId,
			id,
		);
		if (!release) throw new ReleaseNoEncontradoError();

		const claves = release.artefactos.map((a) => a.clave);
		await this.repo.eliminar(id);
		await Promise.all(
			claves.map((clave) => this.almacenamiento.eliminar(clave)),
		);
	}
}
