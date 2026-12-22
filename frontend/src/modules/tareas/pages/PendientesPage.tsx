import { ListTodo, SearchX } from "lucide-react";
import { Button } from "@/core/components/ui/Button";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { BarraFiltrosPendientes } from "../components/BarraFiltrosPendientes";
import { TablaPendientes } from "../components/TablaPendientes";
import { useFiltrosPendientes } from "../hooks/useFiltrosPendientes";
import { usePendientesQuery } from "../hooks/useTareasQuery";

/**
 * Pestaña «Por hacer» de la portada: lo abierto, lo que vence antes primero (RN-43).
 * Con `todas`, la pestaña «Todas»: también lo de organizaciones, equipos y proyectos.
 */
export function PendientesPage({ todas }: { todas?: boolean }) {
	const {
		pagina,
		setPagina,
		filtros,
		actualizarFiltro,
		limpiarFiltros,
		hayFiltrosActivos,
		cantidadFiltrosActivos,
		paramsApi,
		organizacionSeleccionadaId,
	} = useFiltrosPendientes();

	const consulta = usePendientesQuery(pagina, true, todas, paramsApi);
	const total = consulta.data?.totalElementos;

	return (
		<div className="space-y-4">
			<div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
				<BarraFiltrosPendientes
					filtros={filtros}
					hayFiltrosActivos={hayFiltrosActivos}
					cantidadFiltrosActivos={cantidadFiltrosActivos}
					organizacionSeleccionadaId={organizacionSeleccionadaId}
					onCambio={actualizarFiltro}
					onLimpiar={limpiarFiltros}
				/>
				{!consulta.isLoading && total !== undefined && (
					<p
						className="shrink-0 text-xs text-tinta-tenue sm:pt-2"
						aria-live="polite"
					>
						{total} {total === 1 ? "pendiente" : "pendientes"}
					</p>
				)}
			</div>

			<TablaPendientes
				etiqueta={todas ? "Todas las tareas abiertas" : "Tareas por hacer"}
				consulta={consulta}
				onCambioPagina={setPagina}
				vacio={
					hayFiltrosActivos ? (
						<EmptyState
							icono={SearchX}
							titulo="No hay pendientes con estos filtros"
							descripcion="Prueba a ajustar o limpiar los filtros para ver más tareas."
							accion={
								<Button variant="outline" onClick={limpiarFiltros}>
									Limpiar filtros
								</Button>
							}
						/>
					) : (
						<EmptyState
							icono={ListTodo}
							titulo="Nada pendiente"
							descripcion="Crea una tarea y aparecerá aquí, ordenada por vencimiento."
						/>
					)
				}
			/>
		</div>
	);
}
