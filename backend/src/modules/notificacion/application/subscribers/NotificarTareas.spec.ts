import { describe, expect, it, mock } from "bun:test";
import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";
import { NotificarTareas } from "./NotificarTareas";

// Tarea 1 creada por 7 (que asignó), responsable 8; revisa 7.
const preparar = () => {
	const handlers: Record<string, (e: DomainEvent) => Promise<void>> = {};
	const eventBus = {
		subscribe: (nombre: string, h: (e: DomainEvent) => Promise<void>) => {
			handlers[nombre] = h;
		},
	};
	const repo = {
		tarea: mock(async () => ({
			titulo: "Demo",
			organizacionId: 3,
			usuarioId: 7,
			responsableIds: [8],
		})),
		destinatarios: mock(async (ids: number[]) =>
			ids.map((id) => ({ usuarioId: id, nombre: id === 8 ? "Caro" : "Beto" })),
		),
	};
	const notificador = { notificar: mock(async () => {}) };
	new NotificarTareas(
		eventBus as never,
		repo as never,
		notificador as never,
		"https://app.dev",
	).suscribir();
	const cambiar = (anterior: string, nuevo: string, actor: number) =>
		handlers["tarea.estadoCambiado"]({
			eventName: "tarea.estadoCambiado",
			occurredOn: new Date("2026-11-30T12:00:00Z"),
			data: { tareaId: 1, creadorId: 7, revisorIds: [7], anterior, nuevo },
			meta: { usuarioId: actor },
		} as DomainEvent);
	const avisos = () =>
		(
			notificador.notificar.mock.calls as unknown as [
				{ usuarioIds: number[]; clave: string; aviso: { texto: string } },
			][]
		).map(([a]) => ({
			usuarioIds: a.usuarioIds,
			clave: a.clave.split(":").at(-1),
			texto: a.aviso.texto,
		}));
	return { cambiar, avisos };
};

describe("NotificarTareas: cambio de estado", () => {
	it("al pasar a revisión avisa al revisor con quién la envió, sin repetirle el genérico", async () => {
		const { cambiar, avisos } = preparar();
		await cambiar("en_progreso", "en_revision", 8);
		expect(avisos()).toEqual([
			{
				usuarioIds: [7],
				clave: "revision",
				texto: "Caro envió «Demo» a revisión.",
			},
			expect.objectContaining({ usuarioIds: [] }),
		]);
	});

	it("al aprobar o devolver avisa a los responsables", async () => {
		const { cambiar, avisos } = preparar();
		await cambiar("en_revision", "completada", 7);
		await cambiar("en_revision", "en_progreso", 7);
		const resultados = avisos().filter((a) => a.clave === "resultado");
		expect(resultados).toEqual([
			{
				usuarioIds: [8],
				clave: "resultado",
				texto: "Beto aprobó la revisión de «Demo».",
			},
			{
				usuarioIds: [8],
				clave: "resultado",
				texto: "Beto devolvió «Demo»: pasó a En progreso.",
			},
		]);
	});

	it("fuera de revisión solo avisa a quien la creó", async () => {
		const { cambiar, avisos } = preparar();
		await cambiar("pendiente", "en_progreso", 8);
		expect(avisos()).toEqual([expect.objectContaining({ usuarioIds: [7] })]);
	});
});
