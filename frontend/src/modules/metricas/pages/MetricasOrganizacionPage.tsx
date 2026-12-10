import { useState } from "react";
import { Select } from "@/core/components/ui/Select";
import { useEquiposQuery } from "@/modules/equipos/hooks/useEquipos";
import { useMiembrosQuery } from "@/modules/organizaciones/hooks/useMiembros";
import { useOrganizacionActual } from "@/modules/organizaciones/hooks/useOrganizacionActual";
import { ProgresoProyecto } from "@/modules/proyectos/components/ProgresoProyecto";
import { useProyectosQuery } from "@/modules/proyectos/hooks/useProyectos";
import { EstadoMetricas, SelectorPeriodo } from "../components/SelectorPeriodo";
import { PanelMetricas } from "../components/PanelMetricas";
import { useMetricasQuery } from "../hooks/useMetricasQuery";
import { hoyLocal, periodo } from "../utils/metricas";

const aId = (valor: string) => (valor ? Number(valor) : undefined);

/** Métricas de la organización con filtros por periodo, proyecto, equipo y persona. */
export function MetricasOrganizacionPage() {
	const { id: organizacionId } = useOrganizacionActual();
	const [semanas, setSemanas] = useState(12);
	const [proyectoId, setProyectoId] = useState<number>();
	const [equipoId, setEquipoId] = useState<number>();
	const [responsableId, setResponsableId] = useState<number>();
	const { data: proyectos = [] } = useProyectosQuery(organizacionId);
	const { data: equipos = [] } = useEquiposQuery(organizacionId);
	const { data: miembros = [] } = useMiembrosQuery(organizacionId);
	const rango = periodo(semanas, hoyLocal());
	const { data, error } = useMetricasQuery({
		organizacionId,
		proyectoId,
		equipoId,
		responsableId,
		...rango,
	});
	const visibles = proyectos.filter((p) => !proyectoId || p.id === proyectoId);

	return (
		<div className="space-y-4">
			<div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
				<SelectorPeriodo semanas={semanas} onChange={setSemanas} />
				<Select
					aria-label="Proyecto"
					value={proyectoId ?? ""}
					onChange={(e) => setProyectoId(aId(e.target.value))}
				>
					<option value="">Todos los proyectos</option>
					{proyectos.map((p) => (
						<option key={p.id} value={p.id}>
							{p.nombre}
						</option>
					))}
				</Select>
				<Select
					aria-label="Equipo"
					value={equipoId ?? ""}
					onChange={(e) => setEquipoId(aId(e.target.value))}
				>
					<option value="">Todos los equipos</option>
					{equipos.map((e) => (
						<option key={e.id} value={e.id}>
							{e.nombre}
						</option>
					))}
				</Select>
				<Select
					aria-label="Persona"
					value={responsableId ?? ""}
					onChange={(e) => setResponsableId(aId(e.target.value))}
				>
					<option value="">Todas las personas</option>
					{miembros.map((m) => (
						<option key={m.usuarioId} value={m.usuarioId}>
							{m.nombre}
						</option>
					))}
				</Select>
			</div>

			{data ? (
				<PanelMetricas
					metricas={data}
					{...rango}
					nombres={{
						usuarios: new Map(miembros.map((m) => [m.usuarioId, m.nombre])),
						proyectos: new Map(proyectos.map((p) => [p.id, p.nombre])),
					}}
					avance={
						visibles.length > 0 ? (
							<ul className="space-y-2 text-sm">
								{visibles.map((p) => (
									<li key={p.id}>
										<span className="text-tinta">{p.nombre}</span>
										<ProgresoProyecto proyecto={p} />
									</li>
								))}
							</ul>
						) : (
							<p className="text-sm text-tinta-tenue">Sin proyectos.</p>
						)
					}
				/>
			) : (
				<EstadoMetricas error={error} />
			)}
		</div>
	);
}
