import { createFileRoute } from "@tanstack/react-router";
import { PrivacidadPage } from "@/modules/legal/pages/PrivacidadPage";

// Pública: la exige Google Play y se enlaza desde el login.
export const Route = createFileRoute("/privacidad")({
	component: PrivacidadPage,
});
