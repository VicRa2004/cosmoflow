import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { getErrorMessage } from "@/core/api/client";
import {
	type ArchivoDto,
	adjuntosApi,
	type DestinoArchivos,
} from "../api/adjuntosApi";

const clave = ({ recurso, id }: DestinoArchivos) =>
	["archivos", recurso, id] as const;

export function useArchivosQuery(destino: DestinoArchivos) {
	return useQuery({
		queryKey: clave(destino),
		queryFn: () => adjuntosApi.archivos.obtenerTodos(destino),
	});
}

/** Sube los archivos de uno en uno; `progreso` es el del que está subiendo (0–1). */
export function useSubirArchivosMutation(destino: DestinoArchivos) {
	const queryClient = useQueryClient();
	const [progreso, setProgreso] = useState<{
		nombre: string;
		fraccion: number;
	}>();
	const mutation = useMutation({
		mutationFn: async (archivos: File[]) => {
			for (const archivo of archivos) {
				setProgreso({ nombre: archivo.name, fraccion: 0 });
				try {
					await adjuntosApi.archivos.subir(destino, archivo, (fraccion) =>
						setProgreso({ nombre: archivo.name, fraccion }),
					);
				} catch (error) {
					// Uno que falla no frena a los demás.
					toast.error(`${archivo.name}: ${getErrorMessage(error)}`);
				}
				await queryClient.invalidateQueries({ queryKey: clave(destino) });
			}
		},
		onSettled: () => setProgreso(undefined),
	});
	return { ...mutation, progreso };
}

export function useEliminarArchivoMutation(destino: DestinoArchivos) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (archivo: ArchivoDto) => adjuntosApi.archivos.eliminar(archivo),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: clave(destino) }),
		onError: (error) => toast.error(getErrorMessage(error)),
	});
}
