import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getErrorMessage } from "@/core/api/client";
import { type PerfilPropioDto, usuariosApi } from "../api/usuariosApi";

const perfilKey = ["perfil"] as const;

/** Datos privados del propio usuario autenticado (p. ej. fecha de nacimiento). */
export function usePerfilQuery() {
	return useQuery({
		queryKey: perfilKey,
		queryFn: usuariosApi.obtenerPerfil,
		staleTime: Number.POSITIVE_INFINITY,
	});
}

export function useActualizarPerfilMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (fechaNacimiento: string | null) =>
			usuariosApi.actualizarPerfil(fechaNacimiento),
		onSuccess: (guardado: PerfilPropioDto, fechaNacimiento) => {
			queryClient.setQueryData(perfilKey, guardado);
			toast.success(
				fechaNacimiento === null
					? "Fecha de nacimiento eliminada"
					: "Fecha de nacimiento guardada",
			);
		},
		onError: (error) => toast.error(getErrorMessage(error)),
	});
}
