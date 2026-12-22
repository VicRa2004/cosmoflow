import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import {
	type ObtenerIndiceParams,
	type ObtenerNotasParams,
	notasApi,
} from "../api/notasApi";

export const notasKeys = {
	all: ["notas"] as const,
	lists: () => [...notasKeys.all, "list"] as const,
	list: (params: ObtenerNotasParams) => [...notasKeys.lists(), params] as const,
	detalle: (id: number) => [...notasKeys.all, "detalle", id] as const,
	lectura: (id: number) => [...notasKeys.all, "lectura", id] as const,
	enlaces: (id: number) => [...notasKeys.all, "enlaces", id] as const,
	versiones: (id: number) => [...notasKeys.all, "versiones", id] as const,
	explorador: () => [...notasKeys.all, "explorador"] as const,
};

export function useNotasQuery(params: ObtenerNotasParams = {}, activa = true) {
	return useQuery({
		queryKey: notasKeys.list(params),
		queryFn: activa ? () => notasApi.obtenerTodos(params) : skipToken,
		// Mantiene la página anterior visible mientras llega la siguiente.
		placeholderData: keepPreviousData,
	});
}

/** Todas las notas que encajan: el árbol del explorador se monta en el cliente. */
export function useExploradorNotas(params: ObtenerIndiceParams) {
	return useQuery({
		queryKey: [...notasKeys.explorador(), params],
		queryFn: () => notasApi.obtenerIndice(params),
		placeholderData: keepPreviousData,
	});
}

/**
 * Sin `id` no pide nada (alta). El editor solo lee el valor inicial: sin caché al
 * reabrir ni refresco al volver a la pestaña, para no autoguardar sobre datos viejos.
 * En modo `lectura` usa una clave propia para que SSE sí la refresque sin tocar el editor.
 */
export function useNotaQuery(
	id?: number,
	modo: "editor" | "lectura" = "editor",
) {
	return useQuery({
		queryKey:
			modo === "lectura"
				? notasKeys.lectura(id ?? 0)
				: notasKeys.detalle(id ?? 0),
		queryFn: id === undefined ? skipToken : () => notasApi.obtenerUno(id),
		gcTime: 0,
		refetchOnWindowFocus: false,
	});
}

/** Sin `id` no pide nada (alta). */
export function useEnlacesEntrantesQuery(id?: number) {
	return useQuery({
		queryKey: notasKeys.enlaces(id ?? 0),
		queryFn: id === undefined ? skipToken : () => notasApi.enlacesEntrantes(id),
	});
}

/** Solo mientras el historial está abierto. */
export function useVersionesNotaQuery(id: number, activa: boolean) {
	return useQuery({
		queryKey: notasKeys.versiones(id),
		queryFn: activa ? () => notasApi.versiones(id) : skipToken,
	});
}

export function useVersionNotaQuery(id: number, versionId?: number) {
	return useQuery({
		queryKey: [...notasKeys.versiones(id), versionId ?? 0],
		queryFn:
			versionId === undefined
				? skipToken
				: () => notasApi.version(id, versionId),
	});
}
