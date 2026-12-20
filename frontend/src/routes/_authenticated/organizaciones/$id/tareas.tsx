import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { TareasOrganizacionPage } from "@/modules/organizaciones/pages/TareasOrganizacionPage";
import { vistaProyectoSearch } from "@/modules/proyectos/schemas/proyectoSchemas";

export const Route = createFileRoute(
	"/_authenticated/organizaciones/$id/tareas",
)({
	validateSearch: vistaProyectoSearch.extend({
		equipoId: z.coerce.number().int().positive().optional().catch(undefined),
	}),
	component: function TareasOrganizacion() {
		const { vista, equipoId } = Route.useSearch();
		return <TareasOrganizacionPage vista={vista} equipoId={equipoId} />;
	},
});
