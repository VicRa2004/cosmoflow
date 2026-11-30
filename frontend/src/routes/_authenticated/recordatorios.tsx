import { createFileRoute } from "@tanstack/react-router";
import { RecordatoriosPage } from "@/modules/recordatorios/pages/RecordatoriosPage";

export const Route = createFileRoute("/_authenticated/recordatorios")({
	component: RecordatoriosPage,
});
