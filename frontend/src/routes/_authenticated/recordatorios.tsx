import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { RecordatoriosPage } from "@/modules/recordatorios/pages/RecordatoriosPage";

export const Route = createFileRoute("/_authenticated/recordatorios")({
	// `?id=123`: abre el recordatorio al entrar desde la paleta Ctrl+K.
	validateSearch: z.object({
		id: z.coerce.number().int().positive().optional().catch(undefined),
	}),
	component: function Recordatorios() {
		return <RecordatoriosPage idAbrir={Route.useSearch().id} />;
	},
});
