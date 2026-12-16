import type { EstadoRelease, PlataformaArtefacto } from "../../domain/Release";

export interface AmbitoRelease {
	usuarioId: number;
	organizacionId: number;
	proyectoId: number;
}

export interface AutorReleaseDto {
	id: number;
	nombre: string;
}

export interface ArtefactoReleaseDto {
	id: number;
	releaseId: number;
	nombre: string;
	tipo: string;
	plataforma: PlataformaArtefacto;
	bytes: number;
	sha256: string;
	url: string;
	subidoPor: AutorReleaseDto | null;
	createdAt: string;
}

export interface ReleaseDto {
	id: number;
	organizacionId: number;
	proyectoId: number;
	version: string;
	titulo: string;
	notas: string;
	estado: EstadoRelease;
	publicadoEn: string | null;
	createdAt: string;
	updatedAt: string | null;
	creadoPor: AutorReleaseDto | null;
	artefactos: ArtefactoReleaseDto[];
}

export interface CrearReleaseDto {
	version: string;
	titulo: string;
	notas: string;
	estado: EstadoRelease;
}

export interface ActualizarReleaseDto {
	version?: string;
	titulo?: string;
	notas?: string;
	estado?: EstadoRelease;
}
