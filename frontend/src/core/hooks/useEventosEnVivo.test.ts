// @vitest-environment happy-dom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notasKeys } from "@/modules/notas/hooks/useNotasQuery";
import { notificacionesKeys } from "@/modules/notificaciones/hooks/useBandejaNotificaciones";
import { recordatoriosKeys } from "@/modules/recordatorios/hooks/useRecordatorios";
import { tareasKeys } from "@/modules/tareas/hooks/useTareasQuery";
import { crearQueryClientTest, crearWrapperQuery } from "@/test/renderConQuery";
import {
	extraerRecursoCambio,
	RECURSOS_TIEMPO_REAL,
	useEventosEnVivo,
} from "./useEventosEnVivo";

const crearStream = (mensajes: string[], cerrarAlFinal = false) => {
	const encoder = new TextEncoder();
	return new ReadableStream<Uint8Array>({
		start(controller) {
			for (const mensaje of mensajes) {
				controller.enqueue(encoder.encode(mensaje));
			}
			if (cerrarAlFinal) controller.close();
		},
	});
};

describe("extraerRecursoCambio", () => {
	it("lee cada recurso válido", () => {
		for (const recurso of RECURSOS_TIEMPO_REAL) {
			expect(
				extraerRecursoCambio(`event: cambio\ndata: {"recurso":"${recurso}"}`),
			).toBe(recurso);
		}
	});

	it("ignora latidos, eventos desconocidos y JSON malformado", () => {
		expect(extraerRecursoCambio(": latido")).toBeNull();
		expect(
			extraerRecursoCambio('event: otro\ndata: {"recurso":"tareas"}'),
		).toBeNull();
		expect(
			extraerRecursoCambio('event: cambio\ndata: {"recurso":"desconocido"}'),
		).toBeNull();
		expect(extraerRecursoCambio("event: cambio\ndata: {roto")).toBeNull();
		expect(extraerRecursoCambio("event: cambio")).toBeNull();
	});
});

describe("useEventosEnVivo", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it("al conectar invalida los 4 recursos y ante un evento invalida solo ese", async () => {
		const queryClient = crearQueryClientTest();
		const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
		const stream = crearStream([
			": latido\n\n",
			'event: cambio\ndata: {"recurso":"notas"}\n\n',
			'event: cambio\ndata: {"recurso":"notificaciones"}\n\n',
			'event: cambio\ndata: {"recurso":"recordatorios"}\n\n',
			'event: cambio\ndata: {"recurso":"tareas"}\n\n',
		]);
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			new Response(stream, {
				status: 200,
				headers: { "Content-Type": "text/event-stream" },
			}),
		);

		const { unmount } = renderHook(() => useEventosEnVivo(), {
			wrapper: crearWrapperQuery(queryClient),
		});

		await waitFor(() => {
			expect(invalidateSpy).toHaveBeenCalledTimes(8);
		});

		const llamadas = invalidateSpy.mock.calls.map(([arg]) => arg?.queryKey);
		expect(llamadas.slice(0, 4)).toEqual([
			tareasKeys.all,
			notificacionesKeys.bandeja,
			notasKeys.all,
			recordatoriosKeys.all,
		]);
		expect(llamadas.slice(4)).toEqual([
			notasKeys.all,
			notificacionesKeys.bandeja,
			recordatoriosKeys.all,
			tareasKeys.all,
		]);

		// La invalidación de notas excluye `notas/detalle` (editor), pero sí incluye el resto.
		const llamadasNotas = invalidateSpy.mock.calls
			.map(([arg]) => arg)
			.filter(
				(arg) =>
					JSON.stringify(arg?.queryKey) === JSON.stringify(notasKeys.all),
			);
		expect(llamadasNotas).toHaveLength(2);
		for (const llamada of llamadasNotas) {
			const predicate = llamada?.predicate;
			expect(predicate).toBeTypeOf("function");
			expect(predicate?.({ queryKey: notasKeys.detalle(1) } as never)).toBe(
				false,
			);
			expect(predicate?.({ queryKey: notasKeys.lists() } as never)).toBe(true);
			expect(predicate?.({ queryKey: notasKeys.explorador() } as never)).toBe(
				true,
			);
			expect(predicate?.({ queryKey: notasKeys.enlaces(1) } as never)).toBe(
				true,
			);
			expect(predicate?.({ queryKey: notasKeys.versiones(1) } as never)).toBe(
				true,
			);
			expect(predicate?.({ queryKey: notasKeys.lectura(1) } as never)).toBe(
				true,
			);
		}
		unmount();
	});

	it("al reconectar vuelve a invalidar todos los recursos", async () => {
		vi.useFakeTimers();
		const queryClient = crearQueryClientTest();
		const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
		const fetchSpy = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValueOnce(
				new Response(crearStream([], true), {
					status: 200,
					headers: { "Content-Type": "text/event-stream" },
				}),
			)
			.mockResolvedValueOnce(
				new Response(crearStream([], false), {
					status: 200,
					headers: { "Content-Type": "text/event-stream" },
				}),
			);

		const { unmount } = renderHook(() => useEventosEnVivo(), {
			wrapper: crearWrapperQuery(queryClient),
		});

		await vi.waitFor(() => {
			expect(invalidateSpy).toHaveBeenCalledTimes(4);
		});
		expect(fetchSpy).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(5_000);

		await vi.waitFor(() => {
			expect(invalidateSpy).toHaveBeenCalledTimes(8);
		});
		expect(fetchSpy).toHaveBeenCalledTimes(2);
		unmount();
	});
});
