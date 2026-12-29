import {
	keepPreviousData,
	type QueryClient,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { getErrorMessage } from "@/core/api/client";
import { notasKeys } from "@/modules/notas/hooks/useNotasQuery";
import { recordatoriosKeys } from "@/modules/recordatorios/hooks/useRecordatorios";
import { tareasKeys } from "@/modules/tareas/hooks/useTareasQuery";
import { papeleraApi, type TipoPapelera } from "../api/papeleraApi";

// Bajo las claves de cada módulo: borrar una tarea, nota o recordatorio también refresca su papelera.
const claves = {
	tareas: (pagina: number) => [...tareasKeys.all, "papelera", pagina] as const,
	notas: (pagina: number) => [...notasKeys.all, "papelera", pagina] as const,
	recordatorios: (pagina: number) =>
		[...recordatoriosKeys.all, "papelera", pagina] as const,
};

export function usePapeleraTareasQuery(pagina: number) {
	return useQuery({
		queryKey: claves.tareas(pagina),
		queryFn: () => papeleraApi.tareas(pagina),
		placeholderData: keepPreviousData,
	});
}

export function usePapeleraNotasQuery(pagina: number) {
	return useQuery({
		queryKey: claves.notas(pagina),
		queryFn: () => papeleraApi.notas(pagina),
		placeholderData: keepPreviousData,
	});
}

export function usePapeleraRecordatoriosQuery(pagina: number) {
	return useQuery({
		queryKey: claves.recordatorios(pagina),
		queryFn: () => papeleraApi.recordatorios(pagina),
		placeholderData: keepPreviousData,
	});
}

const KEYS_POR_TIPO = {
	tareas: tareasKeys.all,
	notas: notasKeys.all,
	recordatorios: recordatoriosKeys.all,
} as const;

const NOMBRE_POR_TIPO: Record<
	TipoPapelera,
	{ titulo: string; borrado: string }
> = {
	tareas: {
		titulo: "Tarea restaurada",
		borrado: "Tarea borrada definitivamente",
	},
	notas: { titulo: "Nota restaurada", borrado: "Nota borrada definitivamente" },
	recordatorios: {
		titulo: "Recordatorio restaurado",
		borrado: "Recordatorio borrado definitivamente",
	},
};

/**
 * Al borrar un elemento, su detalle da 404 y ese error queda en la caché. Se quita
 * para que, tras restaurarlo, abrirlo pida los datos de nuevo en vez de lanzar el error viejo.
 */
export function quitarErroresDeCache(
	queryClient: QueryClient,
	queryKey: readonly unknown[],
) {
	queryClient.removeQueries({
		queryKey,
		predicate: (query) => query.state.status === "error",
	});
}

/** Restaurar o borrar del todo; refresca las listas del módulo (también la papelera). */
export function usePapeleraMutation(tipo: TipoPapelera) {
	const queryClient = useQueryClient();
	const invalidar = () =>
		queryClient.invalidateQueries({
			queryKey: KEYS_POR_TIPO[tipo],
		});
	const onError = (error: unknown) => toast.error(getErrorMessage(error));
	const textos = NOMBRE_POR_TIPO[tipo];

	const restaurar = useMutation({
		mutationFn: (id: number) => papeleraApi.restaurar(tipo, id),
		onSuccess: () => {
			toast.success(textos.titulo);
			quitarErroresDeCache(queryClient, KEYS_POR_TIPO[tipo]);
			return invalidar();
		},
		onError,
	});
	const eliminar = useMutation({
		mutationFn: (id: number) => papeleraApi.eliminar(tipo, id),
		onSuccess: () => {
			toast.success(textos.borrado);
			return invalidar();
		},
		onError,
	});
	return { restaurar, eliminar };
}
