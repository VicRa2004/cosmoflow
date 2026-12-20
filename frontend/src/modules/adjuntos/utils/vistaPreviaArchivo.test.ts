import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
	clasificarVistaPrevia,
	formatearTamanoArchivo,
	formatearTextoVistaPrevia,
	listarEntradasZip,
	parsearTablaDelimitada,
} from "./vistaPreviaArchivo";

describe("vistaPreviaArchivo", () => {
	it("clasifica correctamente los tipos de archivo soportados y no soportados", () => {
		expect(
			clasificarVistaPrevia({ nombre: "foto.png", tipo: "image/png" }),
		).toBe("imagen");
		expect(
			clasificarVistaPrevia({ nombre: "doc.pdf", tipo: "application/pdf" }),
		).toBe("pdf");
		expect(
			clasificarVistaPrevia({
				nombre: "notas.md",
				tipo: "text/plain; charset=utf-8",
			}),
		).toBe("markdown");
		expect(
			clasificarVistaPrevia({ nombre: "datos.csv", tipo: "text/plain" }),
		).toBe("tabla");
		expect(
			clasificarVistaPrevia({ nombre: "datos.tsv", tipo: "text/plain" }),
		).toBe("tabla");
		expect(
			clasificarVistaPrevia({ nombre: "consulta.sql", tipo: "text/plain" }),
		).toBe("texto");
		expect(
			clasificarVistaPrevia({ nombre: "paquete.zip", tipo: "application/zip" }),
		).toBe("zip");
		expect(
			clasificarVistaPrevia({
				nombre: "informe.docx",
				tipo: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			}),
		).toBe("no_soportado");
	});

	it("formatea JSON válido y trunca textos extensos", () => {
		const json = formatearTextoVistaPrevia('{"a":1,"b":true}', "config.json");
		expect(json.truncado).toBe(false);
		expect(json.texto).toBe('{\n  "a": 1,\n  "b": true\n}');

		const invalido = formatearTextoVistaPrevia("{incompleto", "config.json");
		expect(invalido.texto).toBe("{incompleto");

		const largo = formatearTextoVistaPrevia("abcdef", "log.txt", 3);
		expect(largo).toEqual({ texto: "abc", truncado: true });
	});

	it("parsea CSV y TSV con comillas escapadas, saltos de línea y límite de filas", () => {
		const csv = '\uFEFFNombre,Notas\r\n"Ana, M.","Dice ""hola"""\nLuis,OK\n';
		expect(parsearTablaDelimitada(csv, ",")).toEqual({
			filas: [
				["Nombre", "Notas"],
				["Ana, M.", 'Dice "hola"'],
				["Luis", "OK"],
			],
			truncado: false,
		});

		const tsv = "col1\tcol2\n1\t2\n3\t4";
		expect(parsearTablaDelimitada(tsv, "\t", 2)).toEqual({
			filas: [
				["col1", "col2"],
				["1", "2"],
			],
			truncado: true,
		});
	});

	it("lista entradas de un ZIP ordenadas con sus tamaños", () => {
		const zip = zipSync({
			"src/index.ts": new TextEncoder().encode("console.log(1);"),
			"README.md": new TextEncoder().encode("# Hola"),
		});
		expect(listarEntradasZip(zip)).toEqual([
			{ nombre: "README.md", bytes: 6, esCarpeta: false },
			{ nombre: "src/index.ts", bytes: 15, esCarpeta: false },
		]);
	});

	it("formatea tamaños de archivo de forma legible", () => {
		expect(formatearTamanoArchivo(500)).toBe("500 B");
		expect(formatearTamanoArchivo(2048)).toBe("2 KB");
		expect(formatearTamanoArchivo(1_572_864)).toBe("1.5 MB");
	});
});
