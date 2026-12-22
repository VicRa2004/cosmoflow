import { describe, expect, it } from "vitest";
import {
	cumpleanosDeHoy,
	esAnioBisiesto,
	fechaLocalIso,
	formatearFechaCivil,
	parsearFechaCivil,
} from "./cumpleanos";

const f = (anio: number, mes: number, dia: number) =>
	new Date(anio, mes - 1, dia, 12);

describe("cumpleanos", () => {
	it("detecta años bisiestos según el calendario gregoriano", () => {
		expect(esAnioBisiesto(2024)).toBe(true);
		expect(esAnioBisiesto(2000)).toBe(true);
		expect(esAnioBisiesto(1900)).toBe(false);
		expect(esAnioBisiesto(2026)).toBe(false);
	});

	it("valida y parsea días civiles sin desfase UTC", () => {
		expect(parsearFechaCivil("1996-02-29")).toEqual({
			anio: 1996,
			mes: 2,
			dia: 29,
		});
		expect(parsearFechaCivil("2023-02-29")).toBeNull();
		expect(parsearFechaCivil("1990-13-01")).toBeNull();
		expect(parsearFechaCivil("1990-01-01T00:00:00Z")).toBeNull();
		expect(fechaLocalIso(f(2026, 3, 5))).toBe("2026-03-05");
	});

	it("calcula el cumpleaños normal y la edad exacta", () => {
		expect(cumpleanosDeHoy("1995-12-19", f(2026, 12, 19))).toEqual({
			anio: 2026,
			edad: 31,
		});
		expect(cumpleanosDeHoy("1995-12-19", f(2026, 12, 18))).toBeNull();
	});

	it("felicita el 28 de febrero en años no bisiestos y el 29 en bisiestos", () => {
		expect(cumpleanosDeHoy("1996-02-29", f(2026, 2, 28))).toEqual({
			anio: 2026,
			edad: 30,
		});
		expect(cumpleanosDeHoy("1996-02-29", f(2028, 2, 28))).toBeNull();
		expect(cumpleanosDeHoy("1996-02-29", f(2028, 2, 29))).toEqual({
			anio: 2028,
			edad: 32,
		});
	});

	it("no felicita si falta la fecha, es inválida o aún no cumple 1 año", () => {
		expect(cumpleanosDeHoy(null, f(2026, 12, 19))).toBeNull();
		expect(cumpleanosDeHoy("invalida", f(2026, 12, 19))).toBeNull();
		expect(cumpleanosDeHoy("2026-12-19", f(2026, 12, 19))).toBeNull();
		expect(cumpleanosDeHoy("2027-12-19", f(2026, 12, 19))).toBeNull();
	});

	it("formatea la fecha civil preservando el día exacto", () => {
		expect(formatearFechaCivil("1990-01-01")).toBe("1 de enero de 1990");
	});
});
