import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { refreshAccessToken } from "@/core/api/client";
import { useAuthStore } from "@/core/auth/store";
import { tareasKeys } from "./useTareasQuery";

const REINTENTO_MS = 5_000;

/** ¿Trae este bloque SSE un evento `cambio`? */
export function hayCambio(texto: string): boolean {
	return /^event: cambio$/m.test(texto);
}

/**
 * Escucha `GET /api/eventos` (SSE) y refresca las tareas cuando otro miembro cambia
 * alguna. Con fetch y no EventSource porque este no permite la cabecera Authorization.
 */
export function useTareasEnVivo() {
	const queryClient = useQueryClient();

	useEffect(() => {
		const control = new AbortController();
		const { signal } = control;

		async function escuchar(): Promise<void> {
			const token = useAuthStore.getState().accessToken;
			const res = await fetch("/api/eventos", {
				headers: { Authorization: `Bearer ${token}` },
				signal,
			});
			if (res.status === 401) {
				await refreshAccessToken(token);
				return;
			}
			if (!res.ok || !res.body) return;
			// Lo que cambió mientras no había conexión.
			queryClient.invalidateQueries({ queryKey: tareasKeys.all });
			const decoder = new TextDecoder();
			let pendiente = "";
			// getReader y no `for await`: Safari no itera ReadableStream.
			const lector = res.body.getReader();
			for (;;) {
				const { done, value } = await lector.read();
				if (done) return;
				pendiente += decoder.decode(value, { stream: true });
				const bloques = pendiente.split("\n\n");
				pendiente = bloques.pop() ?? "";
				if (bloques.some(hayCambio)) {
					queryClient.invalidateQueries({ queryKey: tareasKeys.all });
				}
			}
		}

		(async () => {
			while (!signal.aborted) {
				await escuchar().catch(() => undefined);
				if (signal.aborted) return;
				await new Promise((r) => setTimeout(r, REINTENTO_MS));
			}
		})();
		return () => control.abort();
	}, [queryClient]);
}
