// @vitest-environment happy-dom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBloqueoInactividad } from "./useBloqueoInactividad";

const MINUTO = 60_000;

describe("useBloqueoInactividad", () => {
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it("bloquea tras 5 minutos sin actividad, no antes", () => {
		vi.useFakeTimers();
		const bloquear = vi.fn();
		renderHook(() => useBloqueoInactividad(true, bloquear));
		vi.advanceTimersByTime(4 * MINUTO);
		window.dispatchEvent(new Event("keydown"));
		vi.advanceTimersByTime(4 * MINUTO);
		expect(bloquear).not.toHaveBeenCalled();
		vi.advanceTimersByTime(MINUTO);
		expect(bloquear).toHaveBeenCalled();
	});

	it("al volver de una suspensión, la primera pulsación bloquea", () => {
		vi.useFakeTimers();
		const bloquear = vi.fn();
		renderHook(() => useBloqueoInactividad(true, bloquear));
		// El reloj avanza sin que corran los temporizadores.
		vi.setSystemTime(Date.now() + 6 * MINUTO);
		window.dispatchEvent(new Event("pointerdown"));
		expect(bloquear).toHaveBeenCalledOnce();
	});
});
