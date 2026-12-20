import { createHash, randomUUID } from "node:crypto";
import type { Almacenamiento } from "@/core/shared/domain/Almacenamiento";
import { ArtefactoDemasiadoGrandeError } from "../../domain/error/ArtefactoDemasiadoGrandeError";
import { ArtefactoInvalidoError } from "../../domain/error/ArtefactoInvalidoError";
import { ReleaseNoEncontradoError } from "../../domain/error/ReleaseNoEncontradoError";
import type { PlataformaArtefacto } from "../../domain/Release";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import {
	detectarTipoArtefacto,
	EXTENSIONES_ARTEFACTO,
	inferirPlataforma,
} from "../../domain/tipoArtefacto";
import type { AmbitoRelease, ArtefactoReleaseDto } from "../dtos/ReleaseDto";
import { ReleaseMapper } from "../mappers/ReleaseMapper";
import type { AccesoProyectoRelease } from "./verificarAccesoProyecto";

/** Sin rutas ni caracteres de control; los nombres larguísimos conservan la extensión. */
const limpiarNombre = (nombre: string) =>
	(nombre.split(/[\\/]/).pop() ?? "")
		// biome-ignore lint/suspicious/noControlCharactersInRegex: se quitan a propósito
		.replace(/[\u0000-\u001f\u007f]/g, "")
		.trim()
		.slice(-255) || "artefacto";

export class SubirArtefactoUseCase {
	constructor(
		private readonly repo: ReleaseRepository,
		private readonly almacenamiento: Almacenamiento,
		private readonly acceso: AccesoProyectoRelease,
		private readonly maxBytes: number,
	) {}

	async ejecutar(
		ambito: AmbitoRelease,
		releaseId: number,
		entrada: {
			nombre: string;
			datos: Uint8Array;
			plataforma?: PlataformaArtefacto;
		},
	): Promise<ArtefactoReleaseDto> {
		await this.acceso.exigir(ambito);
		const release = await this.repo.buscarPorId(
			ambito.organizacionId,
			ambito.proyectoId,
			releaseId,
		);
		if (!release) throw new ReleaseNoEncontradoError();

		const { datos } = entrada;
		if (datos.byteLength > this.maxBytes) {
			throw new ArtefactoDemasiadoGrandeError(this.maxBytes);
		}
		const nombre = limpiarNombre(entrada.nombre);
		const formato = detectarTipoArtefacto(nombre, datos);
		if (!formato) {
			throw new ArtefactoInvalidoError(
				`«${nombre}» no está permitido o su contenido no coincide con la extensión. Se admiten: ${EXTENSIONES_ARTEFACTO.join(", ")}`,
			);
		}

		const sha256 = createHash("sha256").update(datos).digest("hex");
		const plataforma = entrada.plataforma ?? inferirPlataforma(nombre);
		const clave = `releases/${ambito.organizacionId}/${ambito.proyectoId}/${releaseId}/${randomUUID()}.${formato.ext}`;

		await this.almacenamiento.guardar(clave, datos, formato.tipo);
		try {
			const artefacto = await this.repo.agregarArtefacto({
				releaseId,
				subidoPorId: ambito.usuarioId,
				nombre,
				clave,
				tipo: formato.tipo,
				plataforma,
				bytes: datos.byteLength,
				sha256,
			});
			return ReleaseMapper.artefactoToDto(
				ambito.organizacionId,
				ambito.proyectoId,
				artefacto,
			);
		} catch (error) {
			await this.almacenamiento.eliminar(clave);
			throw error;
		}
	}
}
