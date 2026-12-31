// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/core/components/ErrorBoundary";
import { crearQueryClientTest, crearWrapperQuery } from "@/test/renderConQuery";

const { obtenerUno } = vi.hoisted(() => ({ obtenerUno: vi.fn() }));

vi.mock("../api/organizacionesApi", () => ({
	organizacionesApi: { obtenerUno },
}));
vi.mock("@tanstack/react-router", () => ({
	useMatchRoute: () => () => false,
	Link: ({ to, children }: { to: string; children: ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));

import { OrganizacionLayout } from "./OrganizacionLayout";

function abrirConError(status: number) {
	obtenerUno.mockRejectedValue(
		new AxiosError("falló", undefined, undefined, undefined, {
			status,
		} as AxiosResponse),
	);
	const Query = crearWrapperQuery(crearQueryClientTest());
	render(
		<Query>
			<ErrorBoundary>
				<OrganizacionLayout id={1} />
			</ErrorBoundary>
		</Query>,
	);
}

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("OrganizacionLayout", () => {
	it("ante un 404 avisa de la falta de acceso y ofrece volver (cliente o ajeno)", async () => {
		abrirConError(404);

		await screen.findByText("No tienes acceso a esta organización");
		expect(
			screen
				.getByRole("link", { name: "Volver a mis organizaciones" })
				.getAttribute("href"),
		).toBe("/organizaciones");
	});

	it("los demás errores siguen llegando al límite de error", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		abrirConError(500);

		await screen.findByText("La aplicación ha fallado");
	});
});
