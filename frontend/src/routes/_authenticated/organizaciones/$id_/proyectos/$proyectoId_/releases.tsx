import { createFileRoute } from "@tanstack/react-router";
import { ReleasesProyectoPage } from "@/modules/releases/pages/ReleasesProyectoPage";

// Fuera del layout de la organización (`$id_`): la vista de releases usa todo el ancho.
export const Route = createFileRoute(
	"/_authenticated/organizaciones/$id_/proyectos/$proyectoId_/releases",
)({
	component: function ReleasesProyecto() {
		const { id, proyectoId } = Route.useParams();
		return (
			<ReleasesProyectoPage
				organizacionId={Number(id)}
				proyectoId={Number(proyectoId)}
			/>
		);
	},
});
