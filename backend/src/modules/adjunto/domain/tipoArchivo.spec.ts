import { describe, expect, it } from "bun:test";
import { detectarTipoArchivo } from "./tipoArchivo";

const texto = (s: string) => new TextEncoder().encode(s);
const PDF = texto("%PDF-1.7\n...");
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0]);

describe("detectarTipoArchivo", () => {
	it("debería admitir texto como text/plain, sea cual sea su extensión de texto", () => {
		expect(detectarTipoArchivo("backup.SQL", texto("SELECT 1;"))).toEqual({
			tipo: "text/plain; charset=utf-8",
			ext: "sql",
		});
		expect(detectarTipoArchivo("datos.csv", texto("a,b\nñ,2"))?.ext).toBe(
			"csv",
		);
	});

	it("debería comprobar la firma de PDF, ZIP y Office", () => {
		expect(detectarTipoArchivo("a.pdf", PDF)?.tipo).toBe("application/pdf");
		expect(detectarTipoArchivo("a.zip", ZIP)?.tipo).toBe("application/zip");
		expect(detectarTipoArchivo("a.docx", ZIP)?.ext).toBe("docx");
	});

	it("debería rechazar un binario renombrado y los tipos fuera de la lista", () => {
		expect(detectarTipoArchivo("virus.pdf", EXE)).toBeNull();
		expect(detectarTipoArchivo("virus.txt", EXE)).toBeNull();
		expect(detectarTipoArchivo("a.docx", PDF)).toBeNull();
		expect(detectarTipoArchivo("pagina.html", texto("<script>"))).toBeNull();
		expect(detectarTipoArchivo("dibujo.svg", texto("<svg/>"))).toBeNull();
		expect(detectarTipoArchivo("sin-extension", PDF)).toBeNull();
	});

	it("debería rechazar texto que no es UTF-8", () => {
		expect(
			detectarTipoArchivo("a.txt", new Uint8Array([0xff, 0xfe, 0x41])),
		).toBeNull();
	});
});
