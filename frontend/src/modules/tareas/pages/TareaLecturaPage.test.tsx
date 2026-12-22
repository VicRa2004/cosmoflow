// @vitest-environment happy-dom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/core/components/ErrorBoundary";
import { crearQueryClientTest, crearWrapperQuery } from "@/test/renderConQuery";

const { mocksTareasApi, atras } = vi.hoisted(() => ({
	mocksTareasApi: { obtenerUno: vi.fn(), eliminar: vi.fn() },
	atras: vi.fn(),
}));

vi.mock("../api/tareasApi", () => ({ tareasApi: mocksTareasApi }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@tanstack/react-router", () => ({
	useRouter: () => ({ history: { back: atras } }),
	useNavigate: () => vi.fn(),
	useCanGoBack: () => true,
}));
vi.mock("@/core/auth/usePermisos", () => ({
	usePermisos: () => ({ puede: () => true }),
}));
vi.mock("@/modules/adjuntos/components/PaginaLectura", () => ({
	PaginaLectura: (p: { titulo: string; acciones: ReactNode }) => (
		<>
			<h1>{p.titulo}</h1>
			{p.acciones}
		</>
	),
}));
vi.mock("@/core/components/ui/MenuAcciones", () => ({
	MenuAcciones: (p: {
		acciones: (false | { etiqueta: string; onClick: () => void })[];
	}) =>
		p.acciones.map(
			(a) =>
				a && (
					<button key={a.etiqueta} type="button" onClick={a.onClick}>
						Menú: {a.etiqueta}
					</button>
				),
		),
}));
vi.mock("@/core/components/ui/ConfirmDialog", () => ({
	ConfirmDialog: (p: { abierto: boolean; onConfirmar: () => void }) =>
		p.abierto && (
			<button type="button" onClick={p.onConfirmar}>
				Confirmar
			</button>
		),
}));
vi.mock("../components/BotonCompletar", () => ({ BotonCompletar: () => null }));
vi.mock("../components/MoverTareaDialog", () => ({
	MoverTareaDialog: () => null,
}));
vi.mock("@/modules/plantillas/components/GuardarPlantillaDialog", () => ({
	GuardarPlantillaDialog: () => null,
}));

import { invalidarRecurso } from "@/core/hooks/useEventosEnVivo";
import { TareaLecturaPage } from "./TareaLecturaPage";

const noEncontrada = new Error("Tarea no encontrada");

async function abrirTarea() {
	const queryClient = crearQueryClientTest();
	mocksTareasApi.obtenerUno.mockResolvedValueOnce({
		id: 1,
		titulo: "Mi tarea",
		contenido: "",
		organizacionId: null,
		isFijada: false,
	});
	const Query = crearWrapperQuery(queryClient);
	render(
		<Query>
			<ErrorBoundary>
				<TareaLecturaPage id={1} />
			</ErrorBoundary>
		</Query>,
	);
	await screen.findByText("Mi tarea");
	mocksTareasApi.obtenerUno.mockRejectedValue(noEncontrada);
	return queryClient;
}

function confirmarBorrado() {
	fireEvent.click(screen.getByText("Menú: Eliminar"));
	fireEvent.click(screen.getByText("Confirmar"));
}

describe("TareaLecturaPage al eliminar", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		vi.spyOn(console, "error").mockImplementation(() => undefined);
	});
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	it("sale aunque el aviso SSE recargue la tarea borrada antes de que responda el DELETE", async () => {
		let responder = () => {};
		mocksTareasApi.eliminar.mockReturnValue(
			new Promise<void>((resolve) => {
				responder = resolve;
			}),
		);
		const queryClient = await abrirTarea();
		confirmarBorrado();

		await act(async () => invalidarRecurso(queryClient, "tareas"));
		await waitFor(() =>
			expect(mocksTareasApi.obtenerUno).toHaveBeenCalledTimes(2),
		);
		expect(screen.getByText("Mi tarea")).toBeTruthy();

		await act(async () => responder());
		await waitFor(() => expect(atras).toHaveBeenCalledTimes(1));
	});

	it("si no se está borrando, el error de carga llega a la pantalla de error", async () => {
		const queryClient = await abrirTarea();
		await act(async () => invalidarRecurso(queryClient, "tareas"));
		await waitFor(() => expect(screen.queryByText("Mi tarea")).toBeNull());
		expect(atras).not.toHaveBeenCalled();
	});
});
