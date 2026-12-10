import { describe, expect, it } from "vitest";
import {
	desplazarFechas,
	diasDelMes,
	diasDelRango,
	diasEntre,
	sumarDias,
} from "./calendario";

describe("diasDelMes", () => {
	it("noviembre de 2026 empieza en domingo: seis semanas desde el lunes 26 de octubre", () => {
		const dias = diasDelMes(2026, 10);
		expect(dias).toHaveLength(42);
		expect(dias[0]).toBe("2026-10-26");
		expect(dias.at(-1)).toBe("2026-12-06");
	});

	it("febrero de 2027 empieza en lunes y cabe en cuatro semanas", () => {
		const dias = diasDelMes(2027, 1);
		expect(dias).toHaveLength(28);
		expect(dias[0]).toBe("2027-02-01");
		expect(dias.at(-1)).toBe("2027-02-28");
	});
});

describe("sumarDias y diasEntre", () => {
	it("cruzan meses, años y el cambio de horario", () => {
		expect(sumarDias("2026-12-30", 3)).toBe("2027-01-02");
		expect(sumarDias("2026-03-01", -1)).toBe("2026-02-28");
		expect(diasEntre("2026-03-20", "2026-04-05")).toBe(16);
		expect(diasEntre("2026-12-10", "2026-12-07")).toBe(-3);
	});
});

describe("desplazarFechas", () => {
	const tarea = { fechaInicio: "2026-12-10", fechaVencimiento: "2026-12-14" };

	it("mover conserva la duración y las fechas vacías", () => {
		expect(desplazarFechas(tarea, 2, "ambos")).toEqual({
			fechaInicio: "2026-12-12",
			fechaVencimiento: "2026-12-16",
		});
		expect(
			desplazarFechas(
				{ fechaInicio: null, fechaVencimiento: "2026-12-14" },
				-1,
				"ambos",
			),
		).toEqual({ fechaInicio: null, fechaVencimiento: "2026-12-13" });
	});

	it("estirar no cruza el otro extremo", () => {
		expect(desplazarFechas(tarea, 9, "inicio")).toEqual({
			fechaInicio: "2026-12-14",
			fechaVencimiento: "2026-12-14",
		});
		expect(desplazarFechas(tarea, -9, "fin")).toEqual({
			fechaInicio: "2026-12-10",
			fechaVencimiento: "2026-12-10",
		});
	});

	it("estirar el fin de una tarea con solo inicio le pone vencimiento", () => {
		expect(
			desplazarFechas(
				{ fechaInicio: "2026-12-10", fechaVencimiento: null },
				3,
				"fin",
			),
		).toEqual({ fechaInicio: "2026-12-10", fechaVencimiento: "2026-12-13" });
	});

	it("sin fechas no hay nada que mover", () => {
		expect(
			desplazarFechas(
				{ fechaInicio: null, fechaVencimiento: null },
				1,
				"ambos",
			),
		).toBeNull();
	});
});

describe("diasDelRango", () => {
	it("la semana va de lunes a domingo, aunque el día sea domingo", () => {
		const semana = diasDelRango("2026-12-13", "semana");
		expect(semana[0]).toBe("2026-12-07");
		expect(semana.at(-1)).toBe("2026-12-13");
	});

	it("el mes tiene todos sus días", () => {
		const mes = diasDelRango("2027-02-15", "mes");
		expect(mes).toHaveLength(28);
		expect(mes[0]).toBe("2027-02-01");
	});
});
