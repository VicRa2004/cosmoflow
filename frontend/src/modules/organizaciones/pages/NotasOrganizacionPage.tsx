import { useNavigate } from "@tanstack/react-router";
import { NotebookPen } from "lucide-react";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { Select } from "@/core/components/ui/Select";
import { Spinner } from "@/core/components/ui/Spinner";
import { BovedaNotas } from "@/modules/notas/pages/BovedaNotas";
import { useProyectosQuery } from "@/modules/proyectos/hooks/useProyectos";
import { useProyectosFijados } from "@/modules/proyectos/hooks/useProyectosFijados";
import { useOrganizacionActual } from "../hooks/useOrganizacionActual";

/**
 * Bóveda de notas dentro de la página de la organización. Las notas son de un
 * proyecto (RN-33), así que se elige cuál; sin `?proyectoId=`, el primer fijado.
 */
export function NotasOrganizacionPage({
	proyectoId: proyectoUrl,
	carpetaId,
}: {
	proyectoId?: number;
	carpetaId?: number;
}) {
	const { id: organizacionId } = useOrganizacionActual();
	const navigate = useNavigate();
	const { data: proyectos, error } = useProyectosQuery(organizacionId);
	const { fijados } = useProyectosFijados(organizacionId);

	if (error) throw error;
	if (!proyectos) {
		return (
			<div className="flex justify-center py-16 text-tinta-tenue">
				<Spinner />
			</div>
		);
	}
	if (proyectos.length === 0) {
		return (
			<EmptyState
				icono={NotebookPen}
				titulo="Sin proyectos"
				descripcion="Las notas compartidas viven en un proyecto. Crea uno para empezar."
			/>
		);
	}
	const proyectoId =
		proyectos.find((p) => p.id === proyectoUrl)?.id ??
		proyectos.find((p) => fijados.includes(p.id))?.id ??
		proyectos[0].id;

	return (
		<div className="space-y-4">
			<div className="w-full sm:w-64">
				<Select
					aria-label="Notas del proyecto"
					value={proyectoId}
					onChange={(e) =>
						navigate({
							to: ".",
							search: { proyectoId: Number(e.target.value) },
						})
					}
				>
					{proyectos.map((proyecto) => (
						<option key={proyecto.id} value={proyecto.id}>
							Proyecto · {proyecto.nombre}
						</option>
					))}
				</Select>
			</div>
			<BovedaNotas
				key={proyectoId}
				contexto={{ organizacionId, proyectoId, carpetaId }}
			/>
		</div>
	);
}
