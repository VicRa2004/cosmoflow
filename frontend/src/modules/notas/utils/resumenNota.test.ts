import { describe, expect, it } from "vitest";
import { calcularEstadisticasNota, extraerEncabezados } from "./resumenNota";

describe("resumenNota", () => {
	it("cuenta palabras reales sin sintaxis markdown ni URLs", () => {
		const md = [
			"# Título principal",
			"",
			"- [x] **Tarea** con [enlace](https://ejemplo.com/muy/largo)",
			"- Ver [[Mi Nota|el resumen]]",
		].join("\n");

		const stats = calcularEstadisticasNota(md);
		// Palabras: Título, principal, Tarea, con, enlace, Ver, el, resumen = 8
		expect(stats.palabras).toBe(8);
		expect(stats.minutosLectura).toBe(1);
		expect(stats.caracteres).toBeGreaterThan(30);
	});

	it("devuelve ceros en una nota vacía", () => {
		expect(calcularEstadisticasNota("   \n  ")).toEqual({
			palabras: 0,
			caracteres: 0,
			minutosLectura: 0,
		});
	});

	it("extrae encabezados limpios ignorando comentarios dentro de bloques de código", () => {
		const md = [
			"# Introducción",
			"Texto normal",
			"```bash",
			"# Esto es un comentario, no un título",
			"```",
			"## **Pasos** de [instalación](https://ejemplo.com)",
			"### Detalle `final`",
		].join("\n");

		expect(extraerEncabezados(md)).toEqual([
			{ nivel: 1, texto: "Introducción", indice: 0 },
			{ nivel: 2, texto: "Pasos de instalación", indice: 1 },
			{ nivel: 3, texto: "Detalle final", indice: 2 },
		]);
	});
});
