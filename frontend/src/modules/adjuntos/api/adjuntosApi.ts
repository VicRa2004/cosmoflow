import { apiClient } from "@/core/api/client";
import type { components } from "@/core/api/schema.gen";

export type AdjuntoDto = components["schemas"]["AdjuntoDto"];
export type ArchivoDto = components["schemas"]["ArchivoDto"];
/** Tarea o nota con archivos adjuntos. */
export interface DestinoArchivos {
	recurso: "tareas" | "notas";
	id: number;
}
/** Con quién se comparte la imagen: los miembros de esa organización, equipo o proyecto la ven. */
export type AmbitoAdjunto =
	| { organizacionId: number }
	| { equipoId: number }
	| { proyectoId: number };

export const adjuntosApi = {
	async subir(archivo: File, ambito?: AmbitoAdjunto): Promise<AdjuntoDto> {
		const datos = new FormData();
		datos.append("archivo", archivo);
		// Sin esta cabecera axios convertiría el FormData al JSON por defecto del cliente.
		const response = await apiClient.post<AdjuntoDto>("/adjuntos", datos, {
			headers: { "Content-Type": "multipart/form-data" },
			params: ambito,
		});
		return response.data;
	},

	/** Adjunto privado (`/api/adjuntos/…`) como blob: un `<img src>` no manda el Bearer. */
	async descargar(src: string): Promise<Blob> {
		// El baseURL del cliente ya es `/api`.
		const response = await apiClient.get<Blob>(src.replace(/^\/api/, ""), {
			responseType: "blob",
		});
		return response.data;
	},

	archivos: {
		async obtenerTodos({
			recurso,
			id,
		}: DestinoArchivos): Promise<ArchivoDto[]> {
			const response = await apiClient.get<ArchivoDto[]>(
				`/${recurso}/${id}/archivos`,
			);
			return response.data;
		},

		async subir(
			{ recurso, id }: DestinoArchivos,
			archivo: File,
			onProgreso: (fraccion: number) => void,
		): Promise<ArchivoDto> {
			const datos = new FormData();
			datos.append("archivo", archivo);
			const response = await apiClient.post<ArchivoDto>(
				`/${recurso}/${id}/archivos`,
				datos,
				{
					headers: { "Content-Type": "multipart/form-data" },
					onUploadProgress: (e) => e.total && onProgreso(e.loaded / e.total),
				},
			);
			return response.data;
		},

		async eliminar(archivo: ArchivoDto): Promise<void> {
			await apiClient.delete(archivo.url.replace(/^\/api/, ""));
		},
	},
};
