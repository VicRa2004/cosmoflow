import { useQueries } from "@tanstack/react-query";
import { useState } from "react";
import { EncabezadoPagina } from "@/core/components/ui/EncabezadoPagina";
import { useOrganizacionesQuery } from "@/modules/organizaciones/hooks/useOrganizacionesQuery";
import { proyectosApi } from "@/modules/proyectos/api/proyectosApi";
import { EstadoMetricas, SelectorPeriodo } from "../components/SelectorPeriodo";
import { PanelMetricas } from "../components/PanelMetricas";
import { useMetricasQuery } from "../hooks/useMetricasQuery";
import { hoyLocal, periodo } from "../utils/metricas";

/** «Mis métricas»: mis tareas personales y aquellas de las que soy responsable. */
export function MisMetricasPage() {
	const [semanas, setSemanas] = useState(12);
	const rango = periodo(semanas, hoyLocal());
	const { data, error } = useMetricasQuery(rango);
	const { data: organizaciones } = useOrganizacionesQuery({
		pagina: 1,
		limite: 100,
	});
	// Nombres de proyecto solo de las organizaciones donde completé algo.
	const conEntregas = (data?.entregas.porOrganizacion ?? []).flatMap((o) =>
		o.organizacionId === null ? [] : [o.organizacionId],
	);
	const proyectos = useQueries({
		queries: conEntregas.map((id) => ({
			queryKey: ["metricas", "proyectos", id],
			queryFn: () => proyectosApi.obtenerTodos(id),
		})),
	});

	return (
		<div className="mx-auto max-w-5xl space-y-4">
			<EncabezadoPagina
				titulo="Mis métricas"
				descripcion="Tus tareas personales y en las que eres responsable."
			>
				<div className="w-48">
					<SelectorPeriodo semanas={semanas} onChange={setSemanas} />
				</div>
			</EncabezadoPagina>
			{data ? (
				<PanelMetricas
					metricas={data}
					{...rango}
					nombres={{
						organizaciones: new Map(
							organizaciones?.datos.map((o) => [o.id, o.nombre]),
						),
						proyectos: new Map(
							proyectos
								.flatMap((q) => q.data ?? [])
								.map((p) => [p.id, p.nombre]),
						),
					}}
				/>
			) : (
				<EstadoMetricas error={error} />
			)}
		</div>
	);
}
