import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { getErrorMessage } from "@/core/api/client";
import {
	type ActualizarRecordatorioPayload,
	type CrearRecordatorioPayload,
	type ObtenerRecordatoriosParams,
	recordatoriosApi,
} from "../api/recordatoriosApi";

export const recordatoriosKeys = {
	all: ["recordatorios"] as const,
	lists: () => [...recordatoriosKeys.all, "list"] as const,
	list: (params: ObtenerRecordatoriosParams) =>
		[...recordatoriosKeys.lists(), params] as const,
	detalle: (id: number) => [...recordatoriosKeys.all, "detalle", id] as const,
};

const onError = (error: unknown) => toast.error(getErrorMessage(error));

export function useRecordatoriosQuery(params: ObtenerRecordatoriosParams = {}) {
	return useQuery({
		queryKey: recordatoriosKeys.list(params),
		queryFn: () => recordatoriosApi.obtenerTodos(params),
		placeholderData: keepPreviousData,
	});
}

export function useRecordatorioQuery(id?: number) {
	return useQuery({
		queryKey: recordatoriosKeys.detalle(id ?? 0),
		queryFn: () => recordatoriosApi.obtenerUno(id as number),
		enabled: id !== undefined,
	});
}

export function useRecordatoriosMutations() {
	const queryClient = useQueryClient();
	const invalidar = () =>
		queryClient.invalidateQueries({ queryKey: recordatoriosKeys.all });

	const crear = useMutation({
		mutationFn: (payload: CrearRecordatorioPayload) =>
			recordatoriosApi.crear(payload),
		onSuccess: () => {
			toast.success("Recordatorio creado");
			return invalidar();
		},
		onError,
	});

	const actualizar = useMutation({
		mutationFn: ({
			id,
			datos,
		}: {
			id: number;
			datos: ActualizarRecordatorioPayload;
		}) => recordatoriosApi.actualizar(id, datos),
		onSuccess: () => {
			toast.success("Recordatorio actualizado");
			return invalidar();
		},
		onError,
	});

	const pausar = useMutation({
		mutationFn: (id: number) => recordatoriosApi.pausar(id),
		onSuccess: () => {
			toast.success("Recordatorio pausado");
			return invalidar();
		},
		onError,
	});

	const activar = useMutation({
		mutationFn: (id: number) => recordatoriosApi.activar(id),
		onSuccess: () => {
			toast.success("Recordatorio activado");
			return invalidar();
		},
		onError,
	});

	const eliminar = useMutation({
		mutationFn: (id: number) => recordatoriosApi.eliminar(id),
		onSuccess: () => {
			toast.success("Recordatorio enviado a la papelera");
			return invalidar();
		},
		onError,
	});

	return { crear, actualizar, pausar, activar, eliminar };
}
