import { useBlocker } from "@tanstack/react-router";
import { useAuthStore } from "@/core/auth/store";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";

/** Pide confirmación al salir de la página (o cerrarla) si `sinGuardar()` dice que hay cambios. */
export function AvisoSinGuardar({
	sinGuardar,
	mensaje,
}: {
	sinGuardar: () => boolean;
	mensaje: string;
}) {
	const salida = useBlocker({
		// Con la sesión cerrada ya no se puede guardar: hay que dejar ir al login.
		shouldBlockFn: () =>
			useAuthStore.getState().isAuthenticated && sinGuardar(),
		enableBeforeUnload: sinGuardar,
		withResolver: true,
	});
	return (
		<ConfirmDialog
			abierto={salida.status === "blocked"}
			titulo="¿Salir sin guardar?"
			mensaje={mensaje}
			textoConfirmar="Salir sin guardar"
			peligroso
			onCancelar={() => salida.reset?.()}
			onConfirmar={() => salida.proceed?.()}
		/>
	);
}
