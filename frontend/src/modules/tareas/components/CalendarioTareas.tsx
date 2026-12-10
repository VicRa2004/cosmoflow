import { getErrorMessage } from "@/core/api/client";
import {
	AvisoListaRecortada,
	textoListaRecortada,
} from "@/core/components/ui/AvisoListaRecortada";
import { Spinner } from "@/core/components/ui/Spinner";
import type { ObtenerTareasParams } from "../api/tareasApi";
import { useTareasQuery } from "../hooks/useTareasQuery";
import {
	CalendarioMes,
	NavegacionFechas,
	useMesVisible,
} from "./CalendarioMes";

// shortcut: como el tablero, carga las 200 primeras tareas y avisa si hay más; filtrar por rango en la API si un proyecto pasa de ahí
export const LIMITE_VISTA = 200;

/** Mes con las tareas de la lista (sus filtros); arrastrarlas cambia su vencimiento. */
export function CalendarioTareas({
	filtros,
}: {
	filtros: Omit<ObtenerTareasParams, "pagina" | "limite" | "estado">;
}) {
	const { mes, dias, titulo, mover, irHoy } = useMesVisible();
	const { data, isLoading, isFetching, error } = useTareasQuery({
		...filtros,
		pagina: 1,
		limite: LIMITE_VISTA,
	});

	if (isLoading) return <Spinner />;
	if (error || !data) {
		return (
			<p role="alert" className="text-sm text-rose-400">
				{getErrorMessage(error)}
			</p>
		);
	}

	return (
		<div className="space-y-3">
			<div className="flex items-center justify-between gap-2">
				<h2 className="text-base font-medium capitalize text-tinta">
					{titulo}
				</h2>
				<div className="flex items-center gap-2">
					{isFetching && <Spinner size="sm" />}
					<NavegacionFechas
						unidad="Mes"
						anterior={() => mover(-1)}
						siguiente={() => mover(1)}
						irHoy={irHoy}
					/>
				</div>
			</div>
			<CalendarioMes
				mes={mes}
				dias={dias}
				tareas={data.datos.filter((t) => t.estado !== "cancelada")}
			/>
			<AvisoListaRecortada
				aviso={textoListaRecortada({
					limite: LIMITE_VISTA,
					total: data.totalElementos,
					nombre: "tareas",
					femenino: true,
				})}
			>
				Usa la búsqueda o la lista para ver el resto.
			</AvisoListaRecortada>
		</div>
	);
}
