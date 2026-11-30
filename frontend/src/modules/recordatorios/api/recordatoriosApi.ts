import { apiClient } from "@/core/api/client";
import type { components, paths } from "@/core/api/schema.gen";

export type RecordatorioDto = components["schemas"]["RecordatorioDto"];
export type CrearRecordatorioPayload =
	components["schemas"]["CrearRecordatorio"];
export type ActualizarRecordatorioPayload =
	components["schemas"]["ActualizarRecordatorio"];
export type EstadoRecordatorio = RecordatorioDto["estado"];
export type TipoRepeticion = RecordatorioDto["tipoRepeticion"];

export type RecordatorioPagina =
	paths["/api/recordatorios"]["get"]["responses"][200]["content"]["application/json"];

export interface ObtenerRecordatoriosParams {
	pagina?: number;
	limite?: number;
	ambito?: "personal" | "organizacion";
	organizacionId?: number;
	estado?: EstadoRecordatorio;
}

export const recordatoriosApi = {
	async obtenerTodos(
		params: ObtenerRecordatoriosParams = {},
	): Promise<RecordatorioPagina> {
		const response = await apiClient.get<RecordatorioPagina>("/recordatorios", {
			params,
		});
		return response.data;
	},

	async obtenerUno(id: number): Promise<RecordatorioDto> {
		const response = await apiClient.get<RecordatorioDto>(
			`/recordatorios/${id}`,
		);
		return response.data;
	},

	async crear(payload: CrearRecordatorioPayload): Promise<RecordatorioDto> {
		const response = await apiClient.post<RecordatorioDto>(
			"/recordatorios",
			payload,
		);
		return response.data;
	},

	async actualizar(
		id: number,
		payload: ActualizarRecordatorioPayload,
	): Promise<RecordatorioDto> {
		const response = await apiClient.put<RecordatorioDto>(
			`/recordatorios/${id}`,
			payload,
		);
		return response.data;
	},

	async pausar(id: number): Promise<RecordatorioDto> {
		const response = await apiClient.post<RecordatorioDto>(
			`/recordatorios/${id}/pausar`,
		);
		return response.data;
	},

	async activar(id: number): Promise<RecordatorioDto> {
		const response = await apiClient.post<RecordatorioDto>(
			`/recordatorios/${id}/activar`,
		);
		return response.data;
	},

	async eliminar(id: number): Promise<void> {
		await apiClient.delete(`/recordatorios/${id}`);
	},
};
