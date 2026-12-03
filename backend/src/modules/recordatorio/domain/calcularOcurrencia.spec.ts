import { describe, expect, it } from "bun:test";
import {
	calcularPrimeraOcurrencia,
	calcularSiguienteOcurrencia,
	esZonaHorariaValida,
	localAUtc,
	type ReglaRepeticion,
} from "./calcularOcurrencia";

const reglaBase = (
	overrides: Partial<ReglaRepeticion> = {},
): ReglaRepeticion => ({
	zonaHoraria: "America/Mexico_City",
	fechaInicio: "2026-12-01",
	horaLocal: "09:00",
	tipoRepeticion: "una_vez",
	intervalo: 1,
	diasSemana: [],
	fechaFin: null,
	maxRepeticiones: null,
	...overrides,
});

const exigir = <T>(valor: T | null): T => {
	expect(valor).not.toBeNull();
	if (valor === null) throw new Error("Se esperaba una fecha válida");
	return valor;
};

describe("calcularOcurrencia", () => {
	it("valida zonas horarias IANA", () => {
		expect(esZonaHorariaValida("America/Mexico_City")).toBe(true);
		expect(esZonaHorariaValida("Europe/Madrid")).toBe(true);
		expect(esZonaHorariaValida("Zona/Inexistente")).toBe(false);
	});

	it("convierte hora local a UTC considerando zona horaria y cambios DST", () => {
		// America/Mexico_City está en UTC-6 todo el año (desde 2022).
		expect(
			localAUtc("2026-12-01", "09:00", "America/Mexico_City").toISOString(),
		).toBe("2026-12-01T15:00:00.000Z");

		// Europe/Madrid en invierno (UTC+1) vs verano (UTC+2).
		expect(
			localAUtc("2026-01-15", "09:00", "Europe/Madrid").toISOString(),
		).toBe("2026-01-15T08:00:00.000Z");
		expect(
			localAUtc("2026-07-15", "09:00", "Europe/Madrid").toISOString(),
		).toBe("2026-07-15T07:00:00.000Z");

		// America/New_York salto adelante DST (2026-03-08 02:00 -> 03:00): 02:30 no existe -> 03:00 EDT (07:00Z).
		expect(
			localAUtc("2026-03-08", "02:30", "America/New_York").toISOString(),
		).toBe("2026-03-08T07:00:00.000Z");

		// America/New_York salto atrás DST (2026-11-01 01:30 ocurre dos veces): toma la primera (EDT = 05:30Z).
		expect(
			localAUtc("2026-11-01", "01:30", "America/New_York").toISOString(),
		).toBe("2026-11-01T05:30:00.000Z");
	});

	it("una sola vez devuelve la fecha programada y null tras enviarse", () => {
		const regla = reglaBase();
		const primera = exigir(
			calcularPrimeraOcurrencia(regla, new Date("2026-11-30T12:00:00Z")),
		);
		expect(primera.toISOString()).toBe("2026-12-01T15:00:00.000Z");
		expect(calcularSiguienteOcurrencia(regla, primera, 1)).toBeNull();
	});

	it("diaria con intervalo N y límite por maxRepeticiones", () => {
		const regla = reglaBase({
			tipoRepeticion: "diaria",
			intervalo: 3,
			maxRepeticiones: 2,
		});
		const p1 = exigir(
			calcularPrimeraOcurrencia(regla, new Date("2026-11-30T12:00:00Z")),
		);
		expect(p1.toISOString()).toBe("2026-12-01T15:00:00.000Z");

		const p2 = exigir(calcularSiguienteOcurrencia(regla, p1, 1));
		expect(p2.toISOString()).toBe("2026-12-04T15:00:00.000Z");

		// Al alcanzar 2 envíos termina.
		expect(calcularSiguienteOcurrencia(regla, p2, 2)).toBeNull();
	});

	it("semanal con días específicos e intervalo > 1", () => {
		// 2026-12-01 es martes (día ISO 2). Elegimos martes(2) y jueves(4) cada 2 semanas.
		const regla = reglaBase({
			fechaInicio: "2026-12-01",
			tipoRepeticion: "semanal",
			intervalo: 2,
			diasSemana: [2, 4],
		});
		const p1 = exigir(
			calcularPrimeraOcurrencia(regla, new Date("2026-11-30T12:00:00Z")),
		);
		expect(p1.toISOString()).toBe("2026-12-01T15:00:00.000Z");

		// Misma semana: jueves 2026-12-03.
		const p2 = exigir(calcularSiguienteOcurrencia(regla, p1, 1));
		expect(p2.toISOString()).toBe("2026-12-03T15:00:00.000Z");

		// Salta la semana del 7..13 y cae el martes 2026-12-15.
		const p3 = exigir(calcularSiguienteOcurrencia(regla, p2, 2));
		expect(p3.toISOString()).toBe("2026-12-15T15:00:00.000Z");
	});

	it("mensual día 31 acota meses cortos (febrero/abril) y recupera el 31 en marzo/mayo", () => {
		const regla = reglaBase({
			fechaInicio: "2026-01-31",
			tipoRepeticion: "mensual",
			zonaHoraria: "UTC",
			horaLocal: "10:00",
		});

		const ene = exigir(
			calcularPrimeraOcurrencia(regla, new Date("2026-01-01T00:00:00Z")),
		);
		expect(ene.toISOString()).toBe("2026-01-31T10:00:00.000Z");

		const feb = exigir(calcularSiguienteOcurrencia(regla, ene, 1));
		expect(feb.toISOString()).toBe("2026-02-28T10:00:00.000Z");

		const mar = exigir(calcularSiguienteOcurrencia(regla, feb, 2));
		expect(mar.toISOString()).toBe("2026-03-31T10:00:00.000Z");

		const abr = exigir(calcularSiguienteOcurrencia(regla, mar, 3));
		expect(abr.toISOString()).toBe("2026-04-30T10:00:00.000Z");

		const may = exigir(calcularSiguienteOcurrencia(regla, abr, 4));
		expect(may.toISOString()).toBe("2026-05-31T10:00:00.000Z");
	});

	it("anual 29 de febrero usa 28 en años no bisiestos y vuelve al 29 en el siguiente bisiesto", () => {
		const regla = reglaBase({
			fechaInicio: "2024-02-29",
			tipoRepeticion: "anual",
			zonaHoraria: "UTC",
			horaLocal: "08:00",
		});

		const y2024 = exigir(
			calcularPrimeraOcurrencia(regla, new Date("2024-01-01T00:00:00Z")),
		);
		expect(y2024.toISOString()).toBe("2024-02-29T08:00:00.000Z");

		const y2025 = exigir(calcularSiguienteOcurrencia(regla, y2024, 1));
		expect(y2025.toISOString()).toBe("2025-02-28T08:00:00.000Z");

		// Salto hasta 2028 (bisiesto)
		const y2028 = exigir(
			calcularSiguienteOcurrencia(
				regla,
				y2025,
				2,
				new Date("2027-06-01T00:00:00Z"),
			),
		);
		expect(y2028.toISOString()).toBe("2028-02-29T08:00:00.000Z");
	});

	it("respeta fechaFin y salta ocurrencias pasadas si el servidor estuvo detenido", () => {
		const regla = reglaBase({
			fechaInicio: "2026-12-01",
			tipoRepeticion: "diaria",
			fechaFin: "2026-12-10",
		});
		// El último envío fue el 1 dic, pero ahora es 8 dic a las 16:00Z (10:00 local).
		const sig = calcularSiguienteOcurrencia(
			regla,
			new Date("2026-12-01T15:00:00Z"),
			1,
			new Date("2026-12-08T16:00:00Z"),
		);
		expect(sig?.toISOString()).toBe("2026-12-09T15:00:00.000Z");

		// Si ya pasó fechaFin devuelve null.
		const fin = calcularSiguienteOcurrencia(
			regla,
			new Date("2026-12-10T15:00:00Z"),
			2,
		);
		expect(fin).toBeNull();
	});
});
