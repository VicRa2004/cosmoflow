import { describe, expect, it } from "vitest";
import { esTemporadaNavidena, fiestaDeHoy } from "./navidad";

const f = (anio: number, mes: number, dia: number) =>
	new Date(anio, mes - 1, dia, 12);

describe("esTemporadaNavidena", () => {
	it("del 1 de diciembre al 12 de enero", () => {
		expect(esTemporadaNavidena(f(2026, 11, 30))).toBe(false);
		expect(esTemporadaNavidena(f(2026, 12, 1))).toBe(true);
		expect(esTemporadaNavidena(f(2027, 1, 12))).toBe(true);
		expect(esTemporadaNavidena(f(2027, 1, 13))).toBe(false);
	});
});

describe("fiestaDeHoy", () => {
	it("Navidad y Año Nuevo comparten clave entre sus dos días", () => {
		expect(fiestaDeHoy(f(2026, 12, 24))?.clave).toBe("navidad-2026");
		expect(fiestaDeHoy(f(2026, 12, 25))?.clave).toBe("navidad-2026");
		expect(fiestaDeHoy(f(2026, 12, 31))?.clave).toBe("anio-nuevo-2027");
		expect(fiestaDeHoy(f(2027, 1, 1))).toEqual({
			clave: "anio-nuevo-2027",
			mensaje: "Feliz Año Nuevo 2027",
		});
	});

	it("otros días, nada", () => {
		expect(fiestaDeHoy(f(2026, 12, 26))).toBeNull();
		expect(fiestaDeHoy(f(2027, 1, 2))).toBeNull();
	});
});
