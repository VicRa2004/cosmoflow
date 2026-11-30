import { describe, expect, it } from "vitest";
import { formatearRepeticion } from "./formatearRepeticion";

describe("formatearRepeticion", () => {
	it("resume los distintos tipos de repetición en español", () => {
		expect(
			formatearRepeticion({
				tipoRepeticion: "una_vez",
				intervalo: 1,
				diasSemana: [],
				fechaInicio: "2026-12-01",
				fechaFin: null,
				maxRepeticiones: null,
			}),
		).toBe("Una sola vez");

		expect(
			formatearRepeticion({
				tipoRepeticion: "semanal",
				intervalo: 2,
				diasSemana: [3, 1],
				fechaInicio: "2026-12-01",
				fechaFin: "2026-12-31",
				maxRepeticiones: null,
			}),
		).toBe("Cada 2 semanas · Lun, Mié · hasta 2026-12-31");

		expect(
			formatearRepeticion({
				tipoRepeticion: "mensual",
				intervalo: 1,
				diasSemana: [],
				fechaInicio: "2026-01-31",
				fechaFin: null,
				maxRepeticiones: 6,
			}),
		).toBe("Cada mes · día 31 · 6 veces");
	});
});
