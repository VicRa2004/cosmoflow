import { createFileRoute } from "@tanstack/react-router";
import { PorRevisarPage } from "@/modules/tareas/pages/RevisionPages";

export const Route = createFileRoute("/_authenticated/dashboard/por-revisar")({
	component: PorRevisarPage,
});
