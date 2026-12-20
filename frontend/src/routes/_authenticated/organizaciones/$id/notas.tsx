import { createFileRoute } from "@tanstack/react-router";
import { NotasOrganizacionPage } from "@/modules/organizaciones/pages/NotasOrganizacionPage";
import { contextoNotaSearch } from "@/modules/notas/schemas/notaSchemas";

export const Route = createFileRoute(
	"/_authenticated/organizaciones/$id/notas",
)({
	validateSearch: contextoNotaSearch.omit({ organizacionId: true }),
	component: function NotasOrganizacion() {
		const { proyectoId, carpetaId } = Route.useSearch();
		return (
			<NotasOrganizacionPage proyectoId={proyectoId} carpetaId={carpetaId} />
		);
	},
});
