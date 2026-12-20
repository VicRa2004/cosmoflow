import { apiClient } from "@/core/api/client";
import type { components } from "@/core/api/schema.gen";

export type MetricasTareasDto = components["schemas"]["MetricasTareasDto"];
/** Sin `organizacionId`, «Mis métricas»; `desde`/`hasta` en AAAA-MM-DD, incluidos. */
export interface FiltroMetricas {
	organizacionId?: number;
	proyectoId?: number;
	equipoId?: number;
	responsableId?: number;
	desde: string;
	hasta: string;
}

export const metricasApi = {
	async obtener(filtro: FiltroMetricas): Promise<MetricasTareasDto> {
		const response = await apiClient.get<MetricasTareasDto>(
			"/tareas/metricas",
			{
				params: filtro,
			},
		);
		return response.data;
	},
};
