import {
	useCambiarPreferenciasMutation,
	usePreferenciasQuery,
} from "@/modules/configuracion/hooks/usePreferencias";

/** Igual que `MAX_PROYECTOS_FIJADOS` del backend. */
export const MAX_FIJADOS = 5;

/** Proyectos de una organización fijados en el menú lateral (preferencia de la cuenta). */
export function useProyectosFijados(organizacionId: number) {
	const { data } = usePreferenciasQuery();
	const cambiar = useCambiarPreferenciasMutation();
	const todos = data?.proyectosFijados ?? {};
	const fijados = todos[organizacionId] ?? [];

	const alternar = (proyectoId: number) => {
		const siguientes = fijados.includes(proyectoId)
			? fijados.filter((id) => id !== proyectoId)
			: [...fijados, proyectoId];
		if (siguientes.length > MAX_FIJADOS) return;
		cambiar.mutate({
			proyectosFijados: { ...todos, [organizacionId]: siguientes },
		});
	};

	return { fijados, alternar, lleno: fijados.length >= MAX_FIJADOS };
}
