import { useMemo, useState } from "react";
import {
	contarFiltrosActivos,
	type EstadoFiltrosPendientes,
	filtrosPendientesAParams,
	filtrosPendientesVacios,
	parsearDestinoPendientes,
} from "../utils/filtrosPendientes";

const destinoCompatibleConTipo = (
	tipo: EstadoFiltrosPendientes["tipo"],
	destino: string,
): boolean => {
	if (!destino) return true;
	if (!tipo) return true;
	if (tipo === "personal") return false;
	const parsed = parsearDestinoPendientes(destino);
	return parsed?.tipoDestino === tipo;
};

/** Estado de filtros y paginación para la vista de Pendientes. */
export function useFiltrosPendientes() {
	const [pagina, setPagina] = useState(1);
	const [filtros, setFiltros] = useState<EstadoFiltrosPendientes>(() =>
		filtrosPendientesVacios(),
	);

	const actualizarFiltro = <K extends keyof EstadoFiltrosPendientes>(
		campo: K,
		valor: EstadoFiltrosPendientes[K],
	) => {
		setFiltros((prev) => {
			const next: EstadoFiltrosPendientes = { ...prev, [campo]: valor };

			if (campo === "vencimiento" && valor !== "rango") {
				next.venceDesde = "";
				next.venceHasta = "";
			}

			if (campo === "tipo") {
				if (!destinoCompatibleConTipo(next.tipo, next.destino)) {
					next.destino = "";
				}
				if (next.tipo === "personal") {
					next.tagId = "";
				}
			}

			if (campo === "destino") {
				const parsed = parsearDestinoPendientes(next.destino);
				if (parsed && next.tipo && next.tipo !== parsed.tipoDestino) {
					next.tipo = "";
				}
				next.tagId = "";
			}

			return next;
		});
		setPagina(1);
	};

	const limpiarFiltros = () => {
		setFiltros(filtrosPendientesVacios());
		setPagina(1);
	};

	const cantidadFiltrosActivos = contarFiltrosActivos(filtros);
	const hayFiltrosActivos = cantidadFiltrosActivos > 0;
	const paramsApi = useMemo(() => filtrosPendientesAParams(filtros), [filtros]);
	const organizacionSeleccionadaId = parsearDestinoPendientes(
		filtros.destino,
	)?.organizacionId;

	return {
		pagina,
		setPagina,
		filtros,
		actualizarFiltro,
		limpiarFiltros,
		hayFiltrosActivos,
		cantidadFiltrosActivos,
		paramsApi,
		organizacionSeleccionadaId,
	};
}
