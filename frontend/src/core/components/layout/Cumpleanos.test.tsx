// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SaludoCumpleanos } from "./Cumpleanos";

const estado = vi.hoisted(() => ({
	usuario: { id: 1, nombre: "Ana" },
	fechaNacimiento: "1996-12-24" as string | null,
	decoracionNavidena: false,
	fiestasPendiente: false,
}));

vi.mock("@/core/auth/store", () => ({
	useAuthStore: (
		selector: (s: { usuario: { id: number; nombre: string } }) => unknown,
	) => selector({ usuario: estado.usuario }),
}));

vi.mock("@/modules/usuarios/hooks/usePerfilQuery", () => ({
	usePerfilQuery: () => ({
		data: { fechaNacimiento: estado.fechaNacimiento },
		isPending: false,
	}),
}));

vi.mock("@/modules/configuracion/hooks/usePreferencias", () => ({
	usePreferenciasQuery: () => ({
		data: { decoracionNavidena: estado.decoracionNavidena },
		isPending: false,
	}),
}));

vi.mock("./Navidad", () => ({
	saludoFiestasPendiente: () => estado.fiestasPendiente,
}));

describe("SaludoCumpleanos", () => {
	const originalShowModal = HTMLDialogElement.prototype.showModal;
	const originalClose = HTMLDialogElement.prototype.close;

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 24, 12, 0, 0));
		localStorage.clear();
		estado.usuario = { id: 1, nombre: "Ana" };
		estado.fechaNacimiento = "1996-12-24";
		estado.decoracionNavidena = false;
		estado.fiestasPendiente = false;

		HTMLDialogElement.prototype.showModal = function showModalMock() {
			this.setAttribute("open", "");
		};
		HTMLDialogElement.prototype.close = function closeMock() {
			this.removeAttribute("open");
			this.dispatchEvent(new Event("close"));
		};
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		HTMLDialogElement.prototype.showModal = originalShowModal;
		HTMLDialogElement.prototype.close = originalClose;
	});

	it("muestra la felicitación con la edad y recuerda por usuario y año", async () => {
		const { unmount } = render(<SaludoCumpleanos />);

		await waitFor(() => {
			expect(screen.getByText("¡Feliz cumpleaños!")).toBeTruthy();
		});
		expect(screen.getByText(/30 años/)).toBeTruthy();
		expect(localStorage.getItem("saludo-cumpleanos-1-2026")).toBe("1");

		unmount();

		// Mismo usuario, mismo año: no se repite
		render(<SaludoCumpleanos />);
		expect(screen.queryByText("¡Feliz cumpleaños!")).toBeNull();
		cleanup();

		// Otro usuario: sí se muestra
		estado.usuario = { id: 2, nombre: "Bea" };
		render(<SaludoCumpleanos />);
		await waitFor(() => {
			expect(screen.getByText("¡Feliz cumpleaños!")).toBeTruthy();
		});
		expect(localStorage.getItem("saludo-cumpleanos-2-2026")).toBe("1");
	});

	it("espera a que cierre el saludo de fiestas antes de abrir el de cumpleaños", async () => {
		estado.decoracionNavidena = true;
		estado.fiestasPendiente = true;

		const { rerender } = render(<SaludoCumpleanos fiestasCerrado={false} />);
		expect(screen.queryByText("¡Feliz cumpleaños!")).toBeNull();
		expect(localStorage.getItem("saludo-cumpleanos-1-2026")).toBeNull();

		rerender(<SaludoCumpleanos fiestasCerrado={true} />);
		await waitFor(() => {
			expect(screen.getByText("¡Feliz cumpleaños!")).toBeTruthy();
		});
		expect(localStorage.getItem("saludo-cumpleanos-1-2026")).toBe("1");
	});
});
