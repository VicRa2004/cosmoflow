import { useState } from "react";
import {
	destinoDe,
	type EstadoTarea,
	type OrdenTareas,
} from "../api/tareasApi";
import type { ListaTareasSearch } from "../schemas/tareaSchemas";

/**
 * Estado de filtros, paginación y selección múltiple para la vista de tareas.
 */
export function useFiltrosTareas(contexto: ListaTareasSearch) {
	const {
		organizacionId,
		equipoId,
		proyectoId,
		asignadas,
		asignadasPorMi,
		porRevisar,
	} = contexto;
	const enContexto = organizacionId !== undefined;

	const [pagina, setPagina] = useState(1);
	const [busqueda, setBusqueda] = useState("");
	const [estado, setEstado] = useState<EstadoTarea | "">("pendiente");
	const [soloFijadas, setSoloFijadas] = useState(false);
	const [tagId, setTagId] = useState("");
	const [responsableId, setResponsableId] = useState("");
	const [orden, setOrden] = useState<OrdenTareas>("vencimiento");
	const [seleccionadas, setSeleccionadas] = useState<Set<number>>(
		() => new Set(),
	);

	const limpiarSeleccion = () => setSeleccionadas(new Set());

	const toggleSeleccion = (id: number) =>
		setSeleccionadas((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});

	const toggleTodas = (ids: number[], seleccionar: boolean) =>
		setSeleccionadas((prev) => {
			const next = new Set(prev);
			for (const id of ids) {
				if (seleccionar) next.add(id);
				else next.delete(id);
			}
			return next;
		});

	const cambiarPagina = (p: number) => {
		setPagina(p);
		limpiarSeleccion();
	};

	const cambiarEstado = (nuevo: EstadoTarea | "") => {
		setEstado(nuevo);
		setPagina(1);
		limpiarSeleccion();
	};

	const cambiarTag = (nuevo: string) => {
		setTagId(nuevo);
		setPagina(1);
		limpiarSeleccion();
	};

	const cambiarResponsable = (nuevo: string) => {
		setResponsableId(nuevo);
		setPagina(1);
		limpiarSeleccion();
	};

	const cambiarBusqueda = (nuevo: string) => {
		setBusqueda(nuevo);
		setPagina(1);
		limpiarSeleccion();
	};

	const cambiarOrden = (nuevo: OrdenTareas) => {
		setOrden(nuevo);
		setPagina(1);
		limpiarSeleccion();
	};

	const toggleSoloFijadas = () => {
		setSoloFijadas((v) => !v);
		setPagina(1);
		limpiarSeleccion();
	};

	const resetearPorContexto = () => {
		setPagina(1);
		setTagId("");
		setResponsableId("");
		limpiarSeleccion();
	};

	const filtros = {
		busqueda: busqueda.trim() || undefined,
		fijada: soloFijadas || undefined,
		tagId: tagId ? Number(tagId) : undefined,
		responsableId: responsableId ? Number(responsableId) : undefined,
		orden: orden === "vencimiento" ? undefined : orden,
		...(asignadas
			? { asignadas }
			: asignadasPorMi
				? { asignadasPorMi }
				: porRevisar
					? { porRevisar }
					: enContexto && destinoDe({ organizacionId, equipoId, proyectoId })),
	};

	return {
		pagina,
		busqueda,
		estado,
		soloFijadas,
		tagId,
		responsableId,
		orden,
		seleccionadas,
		filtros,
		limpiarSeleccion,
		toggleSeleccion,
		toggleTodas,
		cambiarPagina,
		cambiarEstado,
		cambiarTag,
		cambiarResponsable,
		cambiarBusqueda,
		cambiarOrden,
		toggleSoloFijadas,
		resetearPorContexto,
	};
}
