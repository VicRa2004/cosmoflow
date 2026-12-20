import {
	AvisoListaRecortada,
	textoListaRecortada,
} from "@/core/components/ui/AvisoListaRecortada";
import { EncabezadoPagina } from "@/core/components/ui/EncabezadoPagina";
import { Spinner } from "@/core/components/ui/Spinner";
import { getErrorMessage } from "@/core/api/client";
import {
	CalendarioMes,
	NavegacionFechas,
	useMesVisible,
} from "../components/CalendarioMes";
import { MenuNuevo } from "../components/MenuNuevo";
import { useCalendarioQuery } from "../hooks/useTareasQuery";

// Tope de `GET /api/tareas/calendario` (PrismaTareaRepository.buscarCalendario). La API
// no da el total: si llegan tantas como el tope, puede haber más.
const TOPE_CALENDARIO = 500;

/** Mes con las tareas personales y las de las organizaciones del usuario. */
export function CalendarioPage() {
	const { mes, dias, titulo, mover, irHoy } = useMesVisible();
	const {
		data = [],
		isFetching,
		error,
	} = useCalendarioQuery(dias[0], dias[dias.length - 1]);
	const abiertas = data.filter(
		(t) => t.estado !== "completada" && t.estado !== "cancelada",
	);

	return (
		<div className="space-y-6">
			<EncabezadoPagina
				titulo={<span className="capitalize">{titulo}</span>}
				descripcion="Tus tareas y las de tus organizaciones, por vencimiento."
			>
				{isFetching && <Spinner size="sm" />}
				<NavegacionFechas
					unidad="Mes"
					anterior={() => mover(-1)}
					siguiente={() => mover(1)}
					irHoy={irHoy}
				/>
				<MenuNuevo soloTareas />
			</EncabezadoPagina>

			{error ? (
				<p role="alert" className="text-sm text-rose-400">
					{getErrorMessage(error)}
				</p>
			) : (
				<CalendarioMes mes={mes} dias={dias} tareas={abiertas} />
			)}
			<AvisoListaRecortada
				aviso={textoListaRecortada({
					limite: TOPE_CALENDARIO,
					cargados: data.length,
					nombre: "tareas",
					femenino: true,
				})}
			/>
		</div>
	);
}
