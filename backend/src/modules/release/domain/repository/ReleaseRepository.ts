import type {
	ArtefactoRelease,
	EstadoRelease,
	PlataformaArtefacto,
	Release,
} from "../Release";

export interface CrearReleaseDatos {
	organizacionId: number;
	proyectoId: number;
	creadoPorId: number;
	version: string;
	titulo: string;
	notas: string;
	estado: EstadoRelease;
	publicadoEn: Date | null;
}

export interface ActualizarReleaseDatos {
	version?: string;
	titulo?: string;
	notas?: string;
	estado?: EstadoRelease;
	publicadoEn?: Date | null;
}

export interface CrearArtefactoDatos {
	releaseId: number;
	subidoPorId: number;
	nombre: string;
	clave: string;
	tipo: string;
	plataforma: PlataformaArtefacto;
	bytes: number;
	sha256: string;
}

export interface ReleaseRepository {
	existeProyecto(organizacionId: number, proyectoId: number): Promise<boolean>;
	buscarPorProyecto(
		organizacionId: number,
		proyectoId: number,
		estado?: EstadoRelease,
	): Promise<Release[]>;
	buscarPorId(
		organizacionId: number,
		proyectoId: number,
		id: number,
	): Promise<Release | null>;
	buscarPorVersion(
		proyectoId: number,
		version: string,
	): Promise<Release | null>;
	crear(datos: CrearReleaseDatos): Promise<Release>;
	actualizar(id: number, datos: ActualizarReleaseDatos): Promise<Release>;
	eliminar(id: number): Promise<void>;
	agregarArtefacto(datos: CrearArtefactoDatos): Promise<ArtefactoRelease>;
	buscarArtefactoPorId(
		releaseId: number,
		artefactoId: number,
	): Promise<ArtefactoRelease | null>;
	eliminarArtefacto(artefactoId: number): Promise<void>;
}
