import { Link } from "@tanstack/react-router";
import { Card } from "@/core/components/ui/Card";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { ProgresoProyecto } from "@/modules/proyectos/components/ProgresoProyecto";
import { useProyectosQuery } from "@/modules/proyectos/hooks/useProyectos";
import {
	MAX_FIJADOS,
	useProyectosFijados,
} from "@/modules/proyectos/hooks/useProyectosFijados";
import { ActividadOrganizacion } from "@/modules/tareas/components/ActividadOrganizacion";
import { CifrasOrganizacion } from "../components/CifrasOrganizacion";
import { useOrganizacionActual } from "../hooks/useOrganizacionActual";

/** Portada de la organización: cifras, proyectos fijados y actividad reciente. */
export function ResumenOrganizacionPage() {
	const { id } = useOrganizacionActual();
	const { data: proyectos } = useProyectosQuery(id);
	const { fijados } = useProyectosFijados(id);
	const proyectosFijados = (proyectos ?? []).filter((p) =>
		fijados.includes(p.id),
	);

	return (
		<div className="space-y-6">
			<CifrasOrganizacion organizacionId={id} />

			<section aria-labelledby="proyectos-fijados" className="space-y-2">
				<h2
					id="proyectos-fijados"
					className="text-sm font-medium text-tinta-suave"
				>
					Proyectos fijados
				</h2>
				{proyectosFijados.length > 0 ? (
					<div className="grid gap-3 sm:grid-cols-3">
						{proyectosFijados.map((proyecto) => (
							<Link
								key={proyecto.id}
								to="/organizaciones/$id/proyectos/$proyectoId"
								params={{ id: String(id), proyectoId: String(proyecto.id) }}
								className="rounded-lg border border-borde bg-superficie p-3 transition-colors hover:border-borde-fuerte"
							>
								<span className="flex items-center gap-2 text-sm font-medium text-tinta">
									<PuntoColor color={proyecto.color} />
									<span className="truncate">{proyecto.nombre}</span>
								</span>
								<ProgresoProyecto proyecto={proyecto} />
							</Link>
						))}
					</div>
				) : (
					<p className="text-sm text-tinta-tenue">
						Fija hasta {MAX_FIJADOS} proyectos con la estrella de{" "}
						<Link
							to="/organizaciones/$id/proyectos"
							params={{ id: String(id) }}
							className="text-indigo-400 hover:underline"
						>
							Proyectos
						</Link>{" "}
						para verlos aquí y en el menú.
					</p>
				)}
			</section>

			<section aria-labelledby="actividad-reciente" className="space-y-2">
				<h2
					id="actividad-reciente"
					className="text-sm font-medium text-tinta-suave"
				>
					Actividad reciente
				</h2>
				<Card className="px-4 py-1 sm:px-4 sm:py-1">
					<ActividadOrganizacion organizacionId={id} />
				</Card>
			</section>
		</div>
	);
}
