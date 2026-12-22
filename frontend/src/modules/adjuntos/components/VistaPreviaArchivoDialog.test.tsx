// @vitest-environment happy-dom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArchivoDto } from "../api/adjuntosApi";
import { adjuntosApi } from "../api/adjuntosApi";
import { VistaPreviaArchivoDialog } from "./VistaPreviaArchivoDialog";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, ...props }: { children?: ReactNode }) => (
		<a {...props}>{children}</a>
	),
}));

function crearArchivo(parcial: Partial<ArchivoDto> = {}): ArchivoDto {
	return {
		id: 1,
		nombre: "ejemplo.txt",
		tipo: "text/plain; charset=utf-8",
		bytes: 128,
		url: "/api/tareas/1/archivos/1",
		createdAt: "2026-12-10T10:00:00.000Z",
		autor: { id: 1, nombre: "Ana" },
		...parcial,
	};
}

describe("VistaPreviaArchivoDialog", () => {
	const originalShowModal = HTMLDialogElement.prototype.showModal;
	const originalClose = HTMLDialogElement.prototype.close;
	const originalCreateObjectURL = URL.createObjectURL;
	const originalRevokeObjectURL = URL.revokeObjectURL;

	beforeEach(() => {
		HTMLDialogElement.prototype.showModal = function showModalMock() {
			this.setAttribute("open", "");
		};
		HTMLDialogElement.prototype.close = function closeMock() {
			this.removeAttribute("open");
		};
		URL.createObjectURL = vi.fn(() => "blob:cosmoflow-preview");
		URL.revokeObjectURL = vi.fn();
	});

	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
		HTMLDialogElement.prototype.showModal = originalShowModal;
		HTMLDialogElement.prototype.close = originalClose;
		URL.createObjectURL = originalCreateObjectURL;
		URL.revokeObjectURL = originalRevokeObjectURL;
	});

	it("previsualiza una imagen y revoca el ObjectURL al desmontar", async () => {
		const descargarSpy = vi
			.spyOn(adjuntosApi, "descargar")
			.mockResolvedValue(new Blob(["png"], { type: "image/png" }));

		const { unmount } = render(
			<VistaPreviaArchivoDialog
				archivos={[crearArchivo({ nombre: "captura.png", tipo: "image/png" })]}
				indice={0}
				onCambiarIndice={vi.fn()}
				onCerrar={vi.fn()}
				onDescargar={vi.fn()}
			/>,
		);

		const img = await screen.findByRole("img", { name: "captura.png" });
		expect(img.getAttribute("src")).toBe("blob:cosmoflow-preview");
		expect(descargarSpy).toHaveBeenCalledWith("/api/tareas/1/archivos/1");

		unmount();
		expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:cosmoflow-preview");
	});

	it("previsualiza un PDF en iframe", async () => {
		vi.spyOn(adjuntosApi, "descargar").mockResolvedValue(
			new Blob(["%PDF-1.7"], { type: "application/pdf" }),
		);

		render(
			<VistaPreviaArchivoDialog
				archivos={[
					crearArchivo({ nombre: "manual.pdf", tipo: "application/pdf" }),
				]}
				indice={0}
				onCambiarIndice={vi.fn()}
				onCerrar={vi.fn()}
				onDescargar={vi.fn()}
			/>,
		);

		const frame = await screen.findByTitle("manual.pdf");
		expect(frame.tagName).toBe("IFRAME");
		expect(frame.getAttribute("src")).toBe("blob:cosmoflow-preview");
	});

	it("permite alternar vista formateada y texto plano en Markdown y navegar entre archivos", async () => {
		vi.spyOn(adjuntosApi, "descargar").mockResolvedValue(
			new Blob(["# Título de prueba\n\nContenido"], { type: "text/plain" }),
		);
		const onCambiarIndice = vi.fn();

		const archivos = [
			crearArchivo({ id: 1, nombre: "guia.md", tipo: "text/plain" }),
			crearArchivo({
				id: 2,
				nombre: "datos.json",
				tipo: "text/plain",
				url: "/api/tareas/1/archivos/2",
			}),
		];

		render(
			<VistaPreviaArchivoDialog
				archivos={archivos}
				indice={0}
				onCambiarIndice={onCambiarIndice}
				onCerrar={vi.fn()}
				onDescargar={vi.fn()}
			/>,
		);

		await waitFor(() => {
			expect(
				screen.getByRole("heading", { name: "Título de prueba" }),
			).toBeTruthy();
		});

		fireEvent.click(screen.getByRole("button", { name: /Ver texto plano/i }));
		expect(screen.getByText(/# Título de prueba/)).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Archivo siguiente" }));
		expect(onCambiarIndice).toHaveBeenCalledWith(1);
	});

	it("no descarga automáticamente formatos binarios no soportados y permite descargarlos", async () => {
		const descargarSpy = vi.spyOn(adjuntosApi, "descargar");
		const onDescargar = vi.fn();
		const docx = crearArchivo({
			nombre: "contrato.docx",
			tipo: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		});

		render(
			<VistaPreviaArchivoDialog
				archivos={[docx]}
				indice={0}
				onCambiarIndice={vi.fn()}
				onCerrar={vi.fn()}
				onDescargar={onDescargar}
			/>,
		);

		expect(
			await screen.findByText(/Vista previa no disponible para archivos DOCX/i),
		).toBeTruthy();
		expect(descargarSpy).not.toHaveBeenCalled();

		fireEvent.click(
			screen.getByRole("button", { name: /Descargar contrato\.docx/i }),
		);
		expect(onDescargar).toHaveBeenCalledWith(docx);
	});
});
