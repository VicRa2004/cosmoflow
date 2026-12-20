import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getErrorMessage } from "@/core/api/client";
import { notificacionesApi } from "../api/notificacionesApi";

export const notificacionesKeys = {
	all: ["notificaciones"] as const,
	bandeja: ["notificaciones", "bandeja"] as const,
};

export function useBandejaNotificacionesQuery(limite = 20) {
	return useQuery({
		queryKey: [...notificacionesKeys.bandeja, limite],
		queryFn: () => notificacionesApi.obtenerBandeja({ pagina: 1, limite }),
		refetchInterval: 60_000,
	});
}

export function useMarcarNotificacionLeidaMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: number) => notificacionesApi.marcarLeida(id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: notificacionesKeys.bandeja });
		},
		onError: (error) => toast.error(getErrorMessage(error)),
	});
}

export function useMarcarTodasLeidasMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => notificacionesApi.marcarTodasLeidas(),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: notificacionesKeys.bandeja });
		},
		onError: (error) => toast.error(getErrorMessage(error)),
	});
}
