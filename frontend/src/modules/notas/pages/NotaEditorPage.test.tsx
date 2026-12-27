// @vitest-environment happy-dom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearQueryClientTest, crearWrapperQuery } from "@/test/renderConQuery";
import type { NotaDto } from "../api/notasApi";
import { notasKeys } from "../hooks/useNotasQuery";

const { mocksNotasApi } = vi.hoisted(() => ({
	mocksNotasApi: {
		obtenerUno: vi.fn(),
		actualizar: vi.fn(),
		crear: vi.fn(),
		enlacesEntrantes: vi.fn(),
	},
}));

vi.mock("../api/notasApi", () => ({ notasApi: mocksNotasApi }));
vi.mock("../hooks/useCarpetas", () => ({
	useCarpetasQuery: () => ({ data: [] }),
}));
const bloqueo = vi.hoisted(() => ({
	actual: undefined as undefined | (() => Promise<boolean>),
}));
vi.mock("@tanstack/react-router", () => ({
	useRouter: () => ({ history: { back: vi.fn() } }),
	useNavigate: () => vi.fn(),
	useCanGoBack: () => false,
	useBlocker: (opciones: { shouldBlockFn: () => Promise<boolean> }) => {
		bloqueo.actual = opciones.shouldBlockFn;
		return { status: "idle", reset: vi.fn(), proceed: vi.fn() };
	},
}));
vi.mock("@/core/auth/usePermisos", () => ({
	usePermisos: () => ({ puede: () => true }),
}));
vi.mock("@/modules/tags/components/SelectorTags", () => ({
	SelectorTags: () => null,
}));
vi.mock("@/modules/adjuntos/components/ArchivosAdjuntos", () => ({
	ArchivosAdjuntos: () => null,
}));
vi.mock("../components/BarraSuperiorNota", () => ({
	BarraSuperiorNota: () => null,
}));
vi.mock("@/modules/adjuntos/components/EditorMarkdown", async () => {
	const { useFieldContext } = await import("@/core/components/form/contextos");
	return {
		EditorMarkdown: ({ label }: { label: string }) => {
			const campo = useFieldContext<string>();
			return (
				<textarea
					aria-label={label}
					value={campo.state.value}
					onChange={(e) => campo.handleChange(e.target.value)}
				/>
			);
		},
	};
});

import { useAuthStore } from "@/core/auth/store";
import { invalidarRecurso } from "@/core/hooks/useEventosEnVivo";
import { abrir, cifrar, derivarLlave, nuevoKdf } from "../utils/cifrado";
import { NotaEditorPage } from "./NotaEditorPage";

const notaBase: NotaDto = {
	id: 1,
	titulo: "Título inicial",
	contenido: "Contenido inicial",
	isCifrada: false,
	color: null,
	isFijada: false,
	tagIds: [],
	carpetaId: null,
	organizacionId: null,
	proyectoId: null,
	createdAt: "2026-12-01T10:00:00.000Z",
	updatedAt: "2026-12-01T10:00:00.000Z",
	version: 1,
};

describe("NotaEditorPage ante invalidaciones SSE", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocksNotasApi.enlacesEntrantes.mockResolvedValue([]);
	});

	afterEach(() => {
		cleanup();
	});

	it("no pisa cambios sin guardar ni mueve el cursor cuando se invalida notasKeys.all", async () => {
		mocksNotasApi.obtenerUno.mockResolvedValueOnce(notaBase);
		const queryClient = crearQueryClientTest();

		render(<NotaEditorPage id={1} />, {
			wrapper: crearWrapperQuery(queryClient),
		});

		const inputTitulo = (await screen.findByLabelText(
			"Título",
		)) as HTMLInputElement;
		const editor = screen.getByLabelText("Contenido") as HTMLTextAreaElement;

		expect(inputTitulo.value).toBe("Título inicial");
		expect(editor.value).toBe("Contenido inicial");

		fireEvent.change(inputTitulo, { target: { value: "Mi borrador local" } });
		fireEvent.change(editor, { target: { value: "Texto sin guardar aquí" } });
		editor.focus();
		editor.setSelectionRange(6, 6);

		// Otro cliente actualiza la nota y dispara un SSE que invalida `notasKeys.all`.
		mocksNotasApi.obtenerUno.mockResolvedValueOnce({
			...notaBase,
			titulo: "Título remoto nuevo",
			contenido: "Contenido remoto que no debe pisar",
			updatedAt: "2026-12-01T10:05:00.000Z",
		});

		await act(async () => {
			await queryClient.invalidateQueries({ queryKey: notasKeys.all });
		});

		await waitFor(() => {
			expect(mocksNotasApi.obtenerUno).toHaveBeenCalledTimes(2);
		});

		expect(inputTitulo.value).toBe("Mi borrador local");
		expect(editor.value).toBe("Texto sin guardar aquí");
		expect(editor.selectionStart).toBe(6);
		expect(editor.selectionEnd).toBe(6);
	});

	it("no rompe el editor si el refetch en segundo plano falla", async () => {
		mocksNotasApi.obtenerUno.mockResolvedValueOnce(notaBase);
		const queryClient = crearQueryClientTest();

		render(<NotaEditorPage id={1} />, {
			wrapper: crearWrapperQuery(queryClient),
		});

		const editor = (await screen.findByLabelText(
			"Contenido",
		)) as HTMLTextAreaElement;
		fireEvent.change(editor, { target: { value: "Cambio local seguro" } });

		mocksNotasApi.obtenerUno.mockRejectedValueOnce(new Error("Fallo de red"));
		await act(async () => {
			await queryClient.invalidateQueries({ queryKey: notasKeys.all });
		});

		await waitFor(() => {
			expect(mocksNotasApi.obtenerUno).toHaveBeenCalledTimes(2);
		});

		expect(editor.value).toBe("Cambio local seguro");
	});

	it("sin tocar el formulario, un aviso SSE de notas no refresca ni dispara autoguardado (eco)", async () => {
		let bd = { ...notaBase };
		mocksNotasApi.obtenerUno.mockImplementation(async () => ({ ...bd }));
		const puts: string[] = [];
		mocksNotasApi.actualizar.mockImplementation(
			async (_id: number, d: Partial<NotaDto>) => {
				puts.push(String(d.contenido));
				bd = { ...bd, ...d };
				return bd;
			},
		);
		const queryClient = crearQueryClientTest();
		render(<NotaEditorPage id={1} />, {
			wrapper: crearWrapperQuery(queryClient),
		});
		await screen.findByLabelText("Contenido");

		// A guarda X1; B recibe el aviso SSE de notas.
		bd = { ...bd, contenido: "A: X1" };
		await act(async () => {
			invalidarRecurso(queryClient, "notas");
		});
		// A sigue escribiendo y guarda X2 antes de que dispare el autoguardado (1 s).
		await act(async () => {
			await new Promise((r) => setTimeout(r, 500));
		});
		bd = { ...bd, contenido: "A: X1 + X2 (lo último)" };
		await act(async () => {
			await new Promise((r) => setTimeout(r, 1000));
		});

		expect(mocksNotasApi.obtenerUno).toHaveBeenCalledTimes(1);
		expect(puts).toEqual([]);
		expect(bd.contenido).toBe("A: X1 + X2 (lo último)");
	});
});

describe("NotaEditorPage con una nota cifrada", () => {
	const CLAVE = "contraseña-larga";

	afterEach(() => {
		cleanup();
	});

	it("la abre con la contraseña y nunca envía ni almacena el texto en claro", async () => {
		vi.clearAllMocks();
		useAuthStore.setState({ isAuthenticated: true });
		mocksNotasApi.enlacesEntrantes.mockResolvedValue([]);
		const llave = await derivarLlave(CLAVE, {
			...nuevoKdf(),
			m: 8192,
			t: 1,
		});
		let bd: NotaDto = {
			...notaBase,
			contenido: "",
			isCifrada: true,
			sobre: await cifrar("texto MUY-SECRETO", llave),
		};
		mocksNotasApi.obtenerUno.mockImplementation(async () => ({ ...bd }));
		mocksNotasApi.actualizar.mockImplementation(
			async (_id: number, datos: Partial<NotaDto>) => {
				bd = { ...bd, ...datos, contenido: "" };
				return bd;
			},
		);
		const queryClient = crearQueryClientTest();
		render(<NotaEditorPage id={1} />, {
			wrapper: crearWrapperQuery(queryClient),
		});

		const clave = await screen.findByLabelText("Contraseña de la nota");
		expect(screen.queryByLabelText("Contenido")).toBeNull();
		fireEvent.change(clave, { target: { value: "otra-contraseña" } });
		fireEvent.click(screen.getByRole("button", { name: "Desbloquear" }));
		await screen.findByText(
			"La contraseña no es correcta o la nota está dañada",
		);

		fireEvent.change(clave, { target: { value: CLAVE } });
		fireEvent.click(screen.getByRole("button", { name: "Desbloquear" }));
		const editor = (await screen.findByLabelText(
			"Contenido",
		)) as HTMLTextAreaElement;
		expect(editor.value).toBe("texto MUY-SECRETO");

		fireEvent.change(editor, { target: { value: "cambio MUY-SECRETO" } });
		// «Bloquear» guarda lo pendiente antes de olvidar la clave.
		fireEvent.click(screen.getByRole("button", { name: "Bloquear" }));
		await screen.findByLabelText("Contraseña de la nota");
		expect(screen.queryByLabelText("Contenido")).toBeNull();

		expect(mocksNotasApi.actualizar).toHaveBeenCalledTimes(1);
		expect((await abrir(bd.sobre, CLAVE)).texto).toBe("cambio MUY-SECRETO");
		const enviado = JSON.stringify(mocksNotasApi.actualizar.mock.calls);
		expect(enviado).not.toContain("MUY-SECRETO");
		expect(enviado).not.toContain('"contenido"');
		const cache = JSON.stringify([
			queryClient
				.getQueryCache()
				.getAll()
				.map((q) => q.state.data),
			queryClient
				.getMutationCache()
				.getAll()
				.map((m) => m.state.variables),
		]);
		expect(cache).not.toContain("MUY-SECRETO");
		expect(JSON.stringify({ ...localStorage })).not.toContain("MUY-SECRETO");
		expect(window.location.href).not.toContain("MUY-SECRETO");
	});

	it("cerrada la sesión, unos cambios sin guardar no impiden ir al login", async () => {
		vi.clearAllMocks();
		useAuthStore.setState({ isAuthenticated: true });
		mocksNotasApi.enlacesEntrantes.mockResolvedValue([]);
		mocksNotasApi.obtenerUno.mockResolvedValue({ ...notaBase });
		mocksNotasApi.actualizar.mockRejectedValue(new Error("401"));
		render(<NotaEditorPage id={1} />, {
			wrapper: crearWrapperQuery(crearQueryClientTest()),
		});
		fireEvent.change(await screen.findByLabelText("Contenido"), {
			target: { value: "a medias" },
		});
		expect(await bloqueo.actual?.()).toBe(true);

		useAuthStore.setState({ isAuthenticated: false });
		expect(await bloqueo.actual?.()).toBe(false);
	});
});
