import { describe, expect, it } from "vitest";
import { motivoNoMover } from "./celdas";

const base = {
	estado: "pendiente" as const,
	bloqueada: false,
	dependencias: [],
	revisorIds: [7],
	equipoId: null,
	proyectoId: 2,
};

describe("motivoNoMover", () => {
	it("deja mover una tarea libre, también a completada sin ser revisor", () => {
		expect(motivoNoMover(base, "en_progreso", 1)).toBeNull();
		expect(motivoNoMover(base, "completada", 1)).toBeNull();
	});

	it("las personales no pasan por revisión", () => {
		expect(
			motivoNoMover({ ...base, proyectoId: null }, "en_revision", 1),
		).toMatch(/equipo o proyecto/);
	});

	it("solo el revisor saca una tarea de revisión", () => {
		const enRevision = { ...base, estado: "en_revision" as const };
		expect(motivoNoMover(enRevision, "en_progreso", 1)).toMatch(/revisor/);
		expect(motivoNoMover(enRevision, "completada", 7)).toBeNull();
	});

	it("bloqueada no empieza ni se completa, pero sí se cancela", () => {
		const bloqueada = {
			...base,
			bloqueada: true,
			dependencias: [{ id: 1, titulo: "x", estado: "pendiente" as const }],
		};
		expect(motivoNoMover(bloqueada, "en_progreso", 1)).toBe(
			"Bloqueada por 1 tarea",
		);
		expect(motivoNoMover(bloqueada, "cancelada", 1)).toBeNull();
	});
});
