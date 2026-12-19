import { apiClient } from "@/core/api/client";
import type { PerfilPropioDto, paths } from "@/core/api/schema.gen";
import type { Usuario } from "@/core/auth/types";

export type { PerfilPropioDto };

export interface ObtenerUsuariosParams {
	pagina?: number;
	limite?: number;
	email?: string;
}

type UsuariosPagina =
	paths["/api/usuarios"]["get"]["responses"][200]["content"]["application/json"];

export const usuariosApi = {
	async obtenerUsuarios(
		params: ObtenerUsuariosParams = {},
	): Promise<UsuariosPagina> {
		const response = await apiClient.get<UsuariosPagina>("/usuarios", {
			params,
		});
		return response.data;
	},

	async obtenerUsuarioPorId(id: number): Promise<Usuario> {
		const response = await apiClient.get<Usuario>(`/usuarios/${id}`);
		return response.data;
	},

	async subirAvatar(archivo: File): Promise<Usuario> {
		const datos = new FormData();
		datos.append("archivo", archivo);
		// Sin esta cabecera axios convertiría el FormData al JSON por defecto del cliente.
		const response = await apiClient.put<Usuario>("/avatares", datos, {
			headers: { "Content-Type": "multipart/form-data" },
		});
		return response.data;
	},

	async eliminarAvatar(): Promise<Usuario> {
		const response = await apiClient.delete<Usuario>("/avatares");
		return response.data;
	},

	async obtenerPerfil(): Promise<PerfilPropioDto> {
		const response = await apiClient.get<PerfilPropioDto>("/perfil");
		return response.data;
	},

	async actualizarPerfil(
		fechaNacimiento: string | null,
	): Promise<PerfilPropioDto> {
		const response = await apiClient.put<PerfilPropioDto>("/perfil", {
			fechaNacimiento,
		});
		return response.data;
	},
};
