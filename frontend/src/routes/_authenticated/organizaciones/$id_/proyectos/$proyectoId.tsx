import { createFileRoute } from "@tanstack/react-router";
import { ProyectoPage } from "@/modules/proyectos/pages/ProyectoPage";
import { vistaProyectoSearch } from "@/modules/proyectos/schemas/proyectoSchemas";

// Fuera del layout de la organización (`$id_`): la página del proyecto usa todo el ancho.
export const Route = createFileRoute(
	"/_authenticated/organizaciones/$id_/proyectos/$proyectoId",
)({
	validateSearch: vistaProyectoSearch,
	component: function Proyecto() {
		const { id, proyectoId } = Route.useParams();
		return (
			<ProyectoPage
				organizacionId={Number(id)}
				proyectoId={Number(proyectoId)}
				vista={Route.useSearch().vista}
			/>
		);
	},
});
