import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { tareasKeys } from "@/modules/tareas/hooks/useTareasQuery";
import { type FiltroMetricas, metricasApi } from "../api/metricasApi";

export function useMetricasQuery(filtro: FiltroMetricas) {
	return useQuery({
		// Bajo las listas de tareas: cambiar una tarea las refresca.
		queryKey: [...tareasKeys.lists(), "metricas", filtro],
		queryFn: () => metricasApi.obtener(filtro),
		placeholderData: keepPreviousData,
	});
}
