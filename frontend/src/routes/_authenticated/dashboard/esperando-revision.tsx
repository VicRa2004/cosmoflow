import { createFileRoute } from "@tanstack/react-router";
import { EsperandoRevisionPage } from "@/modules/tareas/pages/RevisionPages";

export const Route = createFileRoute(
	"/_authenticated/dashboard/esperando-revision",
)({
	component: EsperandoRevisionPage,
});
