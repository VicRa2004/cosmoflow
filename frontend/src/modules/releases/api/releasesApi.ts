import { apiClient } from "@/core/api/client";
import type {
	ArtefactoReleaseDto,
	EstadoRelease,
	PlataformaArtefacto,
	ReleaseDto,
} from "@/core/api/schema.gen";

export type {
	ArtefactoReleaseDto,
	EstadoRelease,
	PlataformaArtefacto,
	ReleaseDto,
};

export interface AmbitoProyectoReleases {
	organizacionId: number;
	proyectoId: number;
}

export interface CrearReleaseInput {
	version: string;
	titulo: string;
	notas: string;
	estado: EstadoRelease;
}

export type ActualizarReleaseInput = Partial<CrearReleaseInput>;

const base = ({ organizacionId, proyectoId }: AmbitoProyectoReleases) =>
	`/organizaciones/${organizacionId}/proyectos/${proyectoId}/releases`;

export const releasesApi = {
	async obtenerTodos(
		ambito: AmbitoProyectoReleases,
		estado?: EstadoRelease,
	): Promise<ReleaseDto[]> {
		const res = await apiClient.get<ReleaseDto[]>(base(ambito), {
			params: estado ? { estado } : undefined,
		});
		return res.data;
	},

	async crear(
		ambito: AmbitoProyectoReleases,
		datos: CrearReleaseInput,
	): Promise<ReleaseDto> {
		const res = await apiClient.post<ReleaseDto>(base(ambito), datos);
		return res.data;
	},

	async actualizar(
		ambito: AmbitoProyectoReleases,
		id: number,
		datos: ActualizarReleaseInput,
	): Promise<ReleaseDto> {
		const res = await apiClient.put<ReleaseDto>(`${base(ambito)}/${id}`, datos);
		return res.data;
	},

	async eliminar(ambito: AmbitoProyectoReleases, id: number): Promise<void> {
		await apiClient.delete(`${base(ambito)}/${id}`);
	},

	async subirArtefacto(
		ambito: AmbitoProyectoReleases,
		releaseId: number,
		archivo: File,
		plataforma: PlataformaArtefacto | undefined,
		onProgreso: (fraccion: number) => void,
	): Promise<ArtefactoReleaseDto> {
		const datos = new FormData();
		datos.append("archivo", archivo);
		const res = await apiClient.post<ArtefactoReleaseDto>(
			`${base(ambito)}/${releaseId}/artefactos`,
			datos,
			{
				headers: { "Content-Type": "multipart/form-data" },
				params: plataforma ? { plataforma } : undefined,
				onUploadProgress: (e) => e.total && onProgreso(e.loaded / e.total),
			},
		);
		return res.data;
	},

	async descargarArtefacto(url: string): Promise<Blob> {
		const res = await apiClient.get<Blob>(url.replace(/^\/api/, ""), {
			responseType: "blob",
		});
		return res.data;
	},

	async eliminarArtefacto(
		ambito: AmbitoProyectoReleases,
		releaseId: number,
		artefactoId: number,
	): Promise<void> {
		await apiClient.delete(
			`${base(ambito)}/${releaseId}/artefactos/${artefactoId}`,
		);
	},
};
