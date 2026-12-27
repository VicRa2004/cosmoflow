import { Link } from "@tanstack/react-router";
import { getErrorMessage } from "@/core/api/client";
import { InsigniaOrigen } from "@/core/components/ui/InsigniaOrigen";
import { Spinner } from "@/core/components/ui/Spinner";
import { useActividadOrganizacionQuery } from "../hooks/useComentarios";
import { describir } from "./ActividadTarea";

/** Lo último que pasó en las tareas de la organización: tarea, quién y qué. */
export function ActividadOrganizacion({
	organizacionId,
	limite = 12,
}: {
	organizacionId: number;
	limite?: number;
}) {
	const { data, isLoading, error } = useActividadOrganizacionQuery(
		organizacionId,
		limite,
	);

	if (isLoading) return <Spinner />;
	if (error || !data) {
		return (
			<p role="alert" className="text-sm text-rose-400">
				{getErrorMessage(error)}
			</p>
		);
	}
	if (data.datos.length === 0) {
		return <p className="text-sm text-tinta-tenue">Aún no hay actividad.</p>;
	}

	return (
		<ol className="divide-y divide-borde">
			{data.datos.map((entrada) => {
				const tareaId = Number(entrada.datos.tareaId);
				return (
					<li key={entrada.id} className="space-y-0.5 py-2 text-sm">
						<Link
							to="/tareas/$id"
							params={{ id: String(tareaId) }}
							className="block truncate font-medium text-tinta hover:text-indigo-400"
						>
							{data.tareas[tareaId] ?? "Tarea"}
						</Link>
						<p className="text-tinta-suave">
							{entrada.actorId === null
								? "Cosmoflow"
								: (data.nombres[entrada.actorId] ?? "Alguien")}{" "}
							{describir(entrada, data.nombres)}
							<InsigniaOrigen
								tokenPersonalId={entrada.tokenPersonalId}
								clienteNombre={entrada.clienteNombre}
								className="ml-1.5 align-middle"
							/>
							<time dateTime={entrada.ocurridoEn} className="text-tinta-tenue">
								{" "}
								·{" "}
								{new Date(entrada.ocurridoEn).toLocaleString("es-ES", {
									dateStyle: "medium",
									timeStyle: "short",
								})}
							</time>
						</p>
					</li>
				);
			})}
		</ol>
	);
}
