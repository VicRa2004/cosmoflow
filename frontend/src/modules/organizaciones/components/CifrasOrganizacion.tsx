import { Card } from "@/core/components/ui/Card";
import { useEquiposQuery } from "@/modules/equipos/hooks/useEquipos";
import { useProyectosQuery } from "@/modules/proyectos/hooks/useProyectos";
import { useMiembrosQuery } from "../hooks/useMiembros";

/** Miembros, equipos y proyectos de la organización. */
export function CifrasOrganizacion({
	organizacionId,
}: {
	organizacionId: number;
}) {
	const { data: miembros } = useMiembrosQuery(organizacionId);
	const { data: equipos } = useEquiposQuery(organizacionId);
	const { data: proyectos } = useProyectosQuery(organizacionId);
	const cifras = [
		{ etiqueta: "Miembros", valor: miembros?.length },
		{ etiqueta: "Equipos", valor: equipos?.length },
		{ etiqueta: "Proyectos", valor: proyectos?.length },
	];

	return (
		<div className="grid grid-cols-3 gap-3">
			{cifras.map(({ etiqueta, valor }) => (
				<Card key={etiqueta} className="p-4 sm:p-4">
					<p className="text-2xl font-semibold tabular-nums text-tinta">
						{valor ?? "…"}
					</p>
					<p className="text-xs text-tinta-tenue">{etiqueta}</p>
				</Card>
			))}
		</div>
	);
}
