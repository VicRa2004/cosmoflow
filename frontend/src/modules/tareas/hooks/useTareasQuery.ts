import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import {
	type DestinoTarea,
	type ObtenerPendientesParams,
	type ObtenerTareasParams,
	tareasApi,
} from "../api/tareasApi";

export type FiltrosPendientesApi = Omit<
	ObtenerPendientesParams,
	"pagina" | "limite" | "sinRevision" | "todas"
>;

const normalizarFiltrosPendientes = (
	filtros?: FiltrosPendientesApi,
): FiltrosPendientesApi => {
	if (!filtros) return {};
	return Object.fromEntries(
		Object.entries(filtros).filter(([, valor]) => valor !== undefined),
	) as FiltrosPendientesApi;
};

export const tareasKeys = {
	all: ["tareas"] as const,
	lists: () => [...tareasKeys.all, "list"] as const,
	list: (params: ObtenerTareasParams) =>
		[...tareasKeys.lists(), params] as const,
	// Bajo `lists()`: las mutaciones que invalidan las listas también la refrescan.
	pendientes: (
		pagina: number,
		sinRevision?: boolean,
		todas?: boolean,
		filtros?: FiltrosPendientesApi,
	) =>
		[
			...tareasKeys.lists(),
			"pendientes",
			pagina,
			!!sinRevision,
			!!todas,
			normalizarFiltrosPendientes(filtros),
		] as const,
	calendario: (desde: string, hasta: string) =>
		[...tareasKeys.lists(), "calendario", desde, hasta] as const,
	estadisticas: (destino: DestinoTarea) =>
		[...tareasKeys.lists(), "estadisticas", destino] as const,
	detalle: (id: number) => [...tareasKeys.all, "detalle", id] as const,
};

export function useTareasQuery(
	params: ObtenerTareasParams = {},
	enabled = true,
) {
	return useQuery({
		queryKey: tareasKeys.list(params),
		queryFn: () => tareasApi.obtenerTodos(params),
		enabled,
		// Mantiene la página anterior visible mientras llega la siguiente.
		placeholderData: keepPreviousData,
	});
}

/**
 * `sinRevision`: sin las «En revisión», que esperan a otro; `todas`: también lo de
 * sus organizaciones, equipos y proyectos, no solo lo personal y asignado.
 */
export function usePendientesQuery(
	pagina: number,
	sinRevision?: boolean,
	todas?: boolean,
	filtros?: FiltrosPendientesApi,
) {
	const filtrosLimpios = normalizarFiltrosPendientes(filtros);
	return useQuery({
		queryKey: tareasKeys.pendientes(pagina, sinRevision, todas, filtrosLimpios),
		queryFn: () =>
			tareasApi.obtenerPendientes({
				pagina,
				limite: 20,
				sinRevision,
				// Sin `false`: la API solo acepta "true".
				todas: todas || undefined,
				...filtrosLimpios,
			}),
		placeholderData: keepPreviousData,
	});
}

export function useCalendarioQuery(desde: string, hasta: string) {
	return useQuery({
		queryKey: tareasKeys.calendario(desde, hasta),
		queryFn: () => tareasApi.calendario(desde, hasta),
		placeholderData: keepPreviousData,
	});
}

/** Sin `id` no pide nada (alta). */
export function useTareaQuery(id?: number) {
	return useQuery({
		queryKey: tareasKeys.detalle(id ?? 0),
		queryFn: id === undefined ? skipToken : () => tareasApi.obtenerUno(id),
	});
}

export function useEstadisticasTareasQuery(destino: DestinoTarea) {
	return useQuery({
		queryKey: tareasKeys.estadisticas(destino),
		queryFn: () => tareasApi.estadisticas(destino),
	});
}

/** «En revisión» que me toca aprobar o devolver (mismo tamaño que Pendientes). */
export const usePorRevisarQuery = (pagina: number) =>
	useTareasQuery({ porRevisar: true, pagina, limite: 20 });

/** En las que soy responsable y ya entregué: esperan a que otro las revise. */
export const useEsperandoRevisionQuery = (pagina: number) =>
	useTareasQuery({
		asignadas: true,
		estado: "en_revision",
		pagina,
		limite: 20,
	});
