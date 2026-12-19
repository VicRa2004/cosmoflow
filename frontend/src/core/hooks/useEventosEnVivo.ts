import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { refreshAccessToken } from "@/core/api/client";
import { useAuthStore } from "@/core/auth/store";
import { notasKeys } from "@/modules/notas/hooks/useNotasQuery";
import { notificacionesKeys } from "@/modules/notificaciones/hooks/useBandejaNotificaciones";
import { recordatoriosKeys } from "@/modules/recordatorios/hooks/useRecordatorios";
import { tareasKeys } from "@/modules/tareas/hooks/useTareasQuery";

const REINTENTO_MS = 5_000;

export const RECURSOS_TIEMPO_REAL = [
	"tareas",
	"notificaciones",
	"notas",
	"recordatorios",
] as const;

export type RecursoTiempoReal = (typeof RECURSOS_TIEMPO_REAL)[number];

const esRecursoTiempoReal = (valor: unknown): valor is RecursoTiempoReal =>
	typeof valor === "string" &&
	(RECURSOS_TIEMPO_REAL as readonly string[]).includes(valor);

/** Lee el recurso de un bloque SSE `event: cambio`; devuelve `null` si no aplica o es inválido. */
export function extraerRecursoCambio(bloque: string): RecursoTiempoReal | null {
	if (!/^event:\s*cambio\r?$/m.test(bloque)) return null;
	const match = bloque.match(/^data:\s*(.+)\r?$/m);
	if (!match?.[1]) return null;
	try {
		const payload: unknown = JSON.parse(match[1]);
		if (
			typeof payload === "object" &&
			payload !== null &&
			"recurso" in payload &&
			esRecursoTiempoReal(payload.recurso)
		) {
			return payload.recurso;
		}
		return null;
	} catch {
		return null;
	}
}

export function invalidarRecurso(
	queryClient: QueryClient,
	recurso: RecursoTiempoReal,
): void {
	switch (recurso) {
		case "tareas":
			queryClient.invalidateQueries({ queryKey: tareasKeys.all });
			break;
		case "notificaciones":
			queryClient.invalidateQueries({ queryKey: notificacionesKeys.bandeja });
			break;
		case "notas":
			// No refrescar el detalle abierto en el editor: evitaría el eco del autoguardado.
			queryClient.invalidateQueries({
				queryKey: notasKeys.all,
				predicate: (query) => query.queryKey[1] !== "detalle",
			});
			break;
		case "recordatorios":
			queryClient.invalidateQueries({ queryKey: recordatoriosKeys.all });
			break;
	}
}

function invalidarTodos(queryClient: QueryClient): void {
	for (const recurso of RECURSOS_TIEMPO_REAL) {
		invalidarRecurso(queryClient, recurso);
	}
}

/**
 * Escucha `GET /api/eventos` (SSE) con una única conexión y refresca solo el recurso
 * que cambió. Al conectar o reconectar invalida todos los recursos. Con `fetch` y no
 * `EventSource` porque este no permite la cabecera `Authorization`.
 */
export function useEventosEnVivo() {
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
			invalidarTodos(queryClient);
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
				const recursos = new Set<RecursoTiempoReal>();
				for (const bloque of bloques) {
					const recurso = extraerRecursoCambio(bloque);
					if (recurso) recursos.add(recurso);
				}
				for (const recurso of recursos) {
					invalidarRecurso(queryClient, recurso);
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
