import type { ArtefactoRelease, Release } from "../../domain/Release";
import type { ArtefactoReleaseDto, ReleaseDto } from "../dtos/ReleaseDto";

export const ReleaseMapper = {
	artefactoToDto(
		organizacionId: number,
		proyectoId: number,
		artefacto: ArtefactoRelease,
	): ArtefactoReleaseDto {
		return {
			id: artefacto.id,
			releaseId: artefacto.releaseId,
			nombre: artefacto.nombre,
			tipo: artefacto.tipo,
			plataforma: artefacto.plataforma,
			bytes: artefacto.bytes,
			sha256: artefacto.sha256,
			url: `/api/organizaciones/${organizacionId}/proyectos/${proyectoId}/releases/${artefacto.releaseId}/artefactos/${artefacto.id}`,
			subidoPor: artefacto.subidoPor,
			createdAt: artefacto.createdAt.toISOString(),
		};
	},

	toDto(release: Release): ReleaseDto {
		return {
			id: release.id,
			organizacionId: release.organizacionId,
			proyectoId: release.proyectoId,
			version: release.version,
			titulo: release.titulo,
			notas: release.notas,
			estado: release.estado,
			publicadoEn: release.publicadoEn?.toISOString() ?? null,
			createdAt: release.createdAt.toISOString(),
			updatedAt: release.updatedAt?.toISOString() ?? null,
			creadoPor: release.creadoPor,
			artefactos: release.artefactos.map((artefacto) =>
				ReleaseMapper.artefactoToDto(
					release.organizacionId,
					release.proyectoId,
					artefacto,
				),
			),
		};
	},
};
