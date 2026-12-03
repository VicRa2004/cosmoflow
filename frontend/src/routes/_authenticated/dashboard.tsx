import { createFileRoute } from "@tanstack/react-router";
import { PendientesLayout } from "@/modules/tareas/pages/PendientesLayout";

export const Route = createFileRoute("/_authenticated/dashboard")({
	component: PendientesLayout,
});
