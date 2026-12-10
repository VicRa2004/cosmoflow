import { createFileRoute } from "@tanstack/react-router";
import { MetricasOrganizacionPage } from "@/modules/metricas/pages/MetricasOrganizacionPage";

export const Route = createFileRoute(
	"/_authenticated/organizaciones/$id/metricas",
)({
	component: MetricasOrganizacionPage,
});
