import { describe, expect, it } from "vitest";
import {
	diasPorSemana,
	formatearHoras,
	lunesDe,
	periodo,
	semanasCompletas,
} from "./metricas";

describe("utilidades de métricas", () => {
	it("el periodo incluye hoy y dura las semanas pedidas", () => {
		expect(periodo(1, "2026-12-10")).toEqual({
			desde: "2026-12-04",
			hasta: "2026-12-10",
		});
	});

	it("rellena con 0 las semanas sin completadas", () => {
		expect(lunesDe("2026-12-06")).toBe("2026-11-30");
		expect(
			semanasCompletas(
				[{ semana: "2026-12-07", completadas: 3 }],
				"2026-11-25",
				"2026-12-10",
			),
		).toEqual([
			{ semana: "2026-11-23", completadas: 0 },
			{ semana: "2026-11-30", completadas: 0 },
			{ semana: "2026-12-07", completadas: 3 },
		]);
	});

	it("el heatmap deja fuera los días que no son del periodo", () => {
		const semanas = diasPorSemana(
			[{ dia: "2026-12-09", completadas: 2 }],
			"2026-12-08",
			"2026-12-10",
		);
		expect(semanas).toHaveLength(1);
		expect(semanas[0].map((d) => d.completadas)).toEqual([
			null,
			0,
			2,
			0,
			null,
			null,
			null,
		]);
	});

	it("formatea horas y días", () => {
		expect(formatearHoras(null)).toBe("—");
		expect(formatearHoras(5.4)).toBe("5 h");
		expect(formatearHoras(84)).toBe("3,5 d");
	});
});
