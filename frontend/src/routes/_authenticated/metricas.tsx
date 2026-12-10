import { createFileRoute } from "@tanstack/react-router";
import { MisMetricasPage } from "@/modules/metricas/pages/MisMetricasPage";

export const Route = createFileRoute("/_authenticated/metricas")({
	component: MisMetricasPage,
});
