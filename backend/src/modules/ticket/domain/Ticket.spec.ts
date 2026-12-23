import { describe, expect, it } from "bun:test";
import { enPlazoDeReapertura, fechasAl, haceDias } from "./Ticket";

const ahora = new Date("2027-01-20T12:00:00Z");

describe("plazos del ticket", () => {
	it("el cliente reabre hasta 14 días desde que se resolvió, aunque se cerrara después", () => {
		const plazo = (resueltoEn: Date | null, cerradoEn: Date | null) =>
			enPlazoDeReapertura({ resueltoEn, cerradoEn }, ahora);
		expect(plazo(haceDias(14, ahora), haceDias(7, ahora))).toBe(true);
		expect(plazo(haceDias(15, ahora), haceDias(1, ahora))).toBe(false);
		// Cerrado sin resolver: cuenta desde el cierre.
		expect(plazo(null, haceDias(2, ahora))).toBe(true);
		expect(plazo(null, haceDias(15, ahora))).toBe(false);
	});

	it("volver a abrir limpia las fechas; cerrar conserva la de resolución", () => {
		expect(fechasAl("en_progreso", ahora)).toEqual({
			resueltoEn: null,
			cerradoEn: null,
		});
		expect(fechasAl("cerrado", ahora)).toEqual({ cerradoEn: ahora });
		expect(fechasAl("resuelto", ahora)).toEqual({
			resueltoEn: ahora,
			cerradoEn: null,
		});
	});
});
