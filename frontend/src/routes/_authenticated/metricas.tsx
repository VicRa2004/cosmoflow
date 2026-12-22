import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/metricas")({
	component: () => <Navigate to="/dashboard/metricas" replace />,
});
