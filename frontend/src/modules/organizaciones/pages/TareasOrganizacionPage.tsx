import { useNavigate } from "@tanstack/react-router";
import { Select } from "@/core/components/ui/Select";
import { useEquiposQuery } from "@/modules/equipos/hooks/useEquipos";
import type { VistaProyecto } from "@/modules/proyectos/schemas/proyectoSchemas";
import { MenuNuevo } from "@/modules/tareas/components/MenuNuevo";
import {
	SelectorVistaTareas,
	useVistaRecordada,
} from "@/modules/tareas/components/SelectorVistaTareas";
import { TareasPage } from "@/modules/tareas/pages/TareasPage";
import { useOrganizacionActual } from "../hooks/useOrganizacionActual";

/**
 * Tareas de la organización (sin equipo ni proyecto) o de uno de sus equipos
 * (`?equipoId=`), en las mismas 4 vistas que el proyecto, dentro de su página.
 */
export function TareasOrganizacionPage({
	equipoId,
	vista: vistaUrl,
}: {
	equipoId?: number;
	vista?: VistaProyecto;
}) {
	const { id: organizacionId } = useOrganizacionActual();
	const navigate = useNavigate();
	const { data: equipos } = useEquiposQuery(organizacionId);
	const vista = useVistaRecordada(
		`cosmoflow:vista-organizacion:${organizacionId}`,
		vistaUrl,
	);
	const contexto = { organizacionId, equipoId };

	return (
		<div className="space-y-5">
			<div className="flex flex-wrap items-center gap-2">
				<SelectorVistaTareas vista={vista} />
				{equipos && equipos.length > 0 && (
					<div className="w-full sm:w-56">
						<Select
							aria-label="Tareas de"
							value={equipoId ?? ""}
							onChange={(e) =>
								navigate({
									to: ".",
									search: (prev) => ({
										...prev,
										equipoId: e.target.value
											? Number(e.target.value)
											: undefined,
									}),
								})
							}
						>
							<option value="">Generales de la organización</option>
							{equipos.map((equipo) => (
								<option key={equipo.id} value={equipo.id}>
									Equipo · {equipo.nombre}
								</option>
							))}
						</Select>
					</div>
				)}
				<div className="ml-auto">
					<MenuNuevo soloTareas contexto={contexto} />
				</div>
			</div>
			{/* key: cambiar de equipo reinicia filtros, página y selección. */}
			<TareasPage
				key={equipoId ?? 0}
				incrustada
				contexto={contexto}
				vistaIncrustada={vista}
			/>
		</div>
	);
}
