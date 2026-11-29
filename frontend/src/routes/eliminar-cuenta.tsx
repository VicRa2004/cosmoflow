import { createFileRoute } from "@tanstack/react-router";
import { EliminarCuentaPage } from "@/modules/legal/pages/EliminarCuentaPage";

// Pública: URL de baja que pide Google Play (Seguridad de los datos).
export const Route = createFileRoute("/eliminar-cuenta")({
	component: EliminarCuentaPage,
});
