export const ESTADOS_RELEASE = ["borrador", "publicado", "archivado"] as const;
export type EstadoRelease = (typeof ESTADOS_RELEASE)[number];

export const PLATAFORMAS_ARTEFACTO = [
	"android",
	"ios",
	"windows",
	"linux",
	"macos",
	"web",
	"recursos",
	"otro",
] as const;
export type PlataformaArtefacto = (typeof PLATAFORMAS_ARTEFACTO)[number];

export interface AutorRelease {
	id: number;
	nombre: string;
}

export interface ArtefactoRelease {
	id: number;
	releaseId: number;
	subidoPorId: number | null;
	subidoPor: AutorRelease | null;
	nombre: string;
	clave: string;
	tipo: string;
	plataforma: PlataformaArtefacto;
	bytes: number;
	sha256: string;
	createdAt: Date;
}

export interface Release {
	id: number;
	organizacionId: number;
	proyectoId: number;
	creadoPorId: number | null;
	creadoPor: AutorRelease | null;
	version: string;
	titulo: string;
	notas: string;
	estado: EstadoRelease;
	publicadoEn: Date | null;
	createdAt: Date;
	updatedAt: Date | null;
	artefactos: ArtefactoRelease[];
}
