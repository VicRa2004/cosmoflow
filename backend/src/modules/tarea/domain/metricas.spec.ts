import { describe, expect, it } from "bun:test";
import { calcularMetricas, type TareaMetrica } from "./metricas";

// Jueves 2026-12-10, mediodía UTC.
const AHORA = new Date("2026-12-10T12:00:00Z");
const en = (iso: string) => new Date(iso);

const tarea = (datos: Partial<TareaMetrica> = {}): TareaMetrica => ({
	organizacionId: 1,
	proyectoId: 10,
	estado: "pendiente",
	fechaVencimiento: null,
	ultimaActividad: AHORA,
	iniciadaEn: null,
	revisionEn: null,
	completadaEn: null,
	responsableIds: [],
	bloqueada: false,
	...datos,
});

const completada = (completadaEn: string, datos: Partial<TareaMetrica> = {}) =>
	tarea({ estado: "completada", completadaEn: en(completadaEn), ...datos });

describe("calcularMetricas", () => {
	it("agrupa las completadas por semana (lunes), proyecto, organización y día", () => {
		const m = calcularMetricas(
			[
				completada("2026-12-07T09:00:00Z"), // lunes
				completada("2026-12-09T09:00:00Z", { proyectoId: null }),
				completada("2026-12-06T23:00:00Z", { organizacionId: 2 }), // domingo: semana anterior
			],
			AHORA,
		);

		expect(m.entregas.porSemana).toEqual([
			{ semana: "2026-11-30", completadas: 1 },
			{ semana: "2026-12-07", completadas: 2 },
		]);
		expect(
			m.entregas.porProyecto.map((p) => [p.proyectoId, p.completadas]),
		).toEqual([
			[10, 2],
			[null, 1],
		]);
		expect(m.entregas.porOrganizacion).toEqual([
			{ organizacionId: 1, completadas: 2 },
			{ organizacionId: 2, completadas: 1 },
		]);
		expect(m.actividad).toEqual([
			{ dia: "2026-12-06", completadas: 1 },
			{ dia: "2026-12-07", completadas: 1 },
			{ dia: "2026-12-09", completadas: 1 },
		]);
	});

	it("calcula ciclo, revisión y % a tiempo solo con los datos que hay", () => {
		const m = calcularMetricas(
			[
				completada("2026-12-02T10:00:00Z", {
					iniciadaEn: en("2026-12-01T10:00:00Z"), // 24 h
					revisionEn: en("2026-12-02T06:00:00Z"), // 4 h en revisión
					fechaVencimiento: "2026-12-02",
					responsableIds: [5],
				}),
				completada("2026-12-04T10:00:00Z", {
					iniciadaEn: en("2026-12-04T00:00:00Z"), // 10 h
					fechaVencimiento: "2026-12-03", // tarde
					responsableIds: [5, 6],
				}),
				completada("2026-12-05T10:00:00Z"), // sin marcas: no cuenta en tiempos
			],
			AHORA,
		);

		expect(m.tiempos).toEqual({
			cicloHoras: 17,
			revisionHoras: 4,
			aTiempo: 0.5,
			conVencimiento: 2,
		});
		expect(m.personas).toEqual([
			{ usuarioId: 5, completadas: 2, abiertas: 0, cicloHoras: 17 },
			{ usuarioId: 6, completadas: 1, abiertas: 0, cicloHoras: 10 },
		]);
	});

	it("cuenta la salud de las abiertas", () => {
		const m = calcularMetricas(
			[
				tarea({ fechaVencimiento: "2026-12-09", responsableIds: [5] }), // vencida
				tarea({ fechaVencimiento: "2026-12-10", responsableIds: [5] }), // vence hoy: no
				tarea({ estado: "en_progreso", bloqueada: true, responsableIds: [6] }),
				tarea({ ultimaActividad: en("2026-11-20T00:00:00Z") }), // estancada y sin responsable
				tarea({ organizacionId: null }), // personal: no cuenta como sin responsable
				tarea({ estado: "cancelada" }), // no está abierta
			],
			AHORA,
		);

		expect(m.salud).toEqual({
			abiertas: 5,
			vencidas: 1,
			bloqueadas: 1,
			sinResponsable: 1,
			estancadas: 1,
		});
		expect(m.personas.map((p) => [p.usuarioId, p.abiertas])).toEqual([
			[5, 2],
			[6, 1],
		]);
		expect(m.tiempos.aTiempo).toBeNull();
	});
});
