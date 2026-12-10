import { createFileRoute } from "@tanstack/react-router";
import { ResumenOrganizacionPage } from "@/modules/organizaciones/pages/ResumenOrganizacionPage";

export const Route = createFileRoute("/_authenticated/organizaciones/$id/")({
	component: ResumenOrganizacionPage,
});
