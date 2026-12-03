import { describe, expect, it } from "vitest";
import {
	formValuesAPayload,
	recordatorioFormSchema,
	recordatorioFormVacio,
} from "./recordatorioSchemas";

describe("recordatorioSchemas", () => {
	it("valida un recordatorio personal de una vez y genera el payload", () => {
		const base = {
			...recordatorioFormVacio(),
			titulo: "Pagar renta",
			fechaInicio: "2026-12-05",
			horaLocal: "09:30",
		};
		const parsed = recordatorioFormSchema.parse(base);
		expect(formValuesAPayload(parsed)).toMatchObject({
			titulo: "Pagar renta",
			organizacionId: null,
			tipoRepeticion: "una_vez",
			intervalo: 1,
			fechaFin: null,
			maxRepeticiones: null,
		});
	});

	it("exige días en repetición semanal y destinatarios en organización cuando no es para todos", () => {
		const invalido = {
			...recordatorioFormVacio(),
			titulo: "Standup",
			organizacionId: "4",
			paraTodos: false,
			destinatarioIds: [],
			tipoRepeticion: "semanal" as const,
			diasSemana: [],
		};
		const resultado = recordatorioFormSchema.safeParse(invalido);
		expect(resultado.success).toBe(false);
		if (!resultado.success) {
			const rutas = resultado.error.issues.map((i) => i.path.join("."));
			expect(rutas).toContain("destinatarioIds");
			expect(rutas).toContain("diasSemana");
		}
	});
});
