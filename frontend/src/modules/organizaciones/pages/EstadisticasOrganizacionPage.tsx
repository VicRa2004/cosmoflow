import { EstadisticasTareas } from "@/modules/tareas/components/EstadisticasTareas";
import { CifrasOrganizacion } from "../components/CifrasOrganizacion";
import { useMiembrosQuery } from "../hooks/useMiembros";
import { useOrganizacionActual } from "../hooks/useOrganizacionActual";

/** Tamaño de la organización y recuento de sus tareas (sin las de equipos y proyectos). */
export function EstadisticasOrganizacionPage() {
	const { id } = useOrganizacionActual();
	const { data: miembros } = useMiembrosQuery(id);

	return (
		<div className="space-y-4">
			<CifrasOrganizacion organizacionId={id} />
			<EstadisticasTareas
				destino={{ organizacionId: id }}
				titulo="Tareas de la organización"
				nombres={new Map(miembros?.map((m) => [m.usuarioId, m.nombre]))}
			/>
		</div>
	);
}
