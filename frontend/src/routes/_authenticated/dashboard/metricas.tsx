import { createFileRoute } from "@tanstack/react-router";
import { MisMetricasPage } from "@/modules/metricas/pages/MisMetricasPage";

export const Route = createFileRoute("/_authenticated/dashboard/metricas")({
	component: () => <MisMetricasPage embebida />,
});
