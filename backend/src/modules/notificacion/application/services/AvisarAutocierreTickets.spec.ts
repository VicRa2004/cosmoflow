import { describe, expect, it, mock } from "bun:test";
import { AvisarAutocierreTickets } from "./AvisarAutocierreTickets";

const DIA_MS = 24 * 60 * 60 * 1000;

describe("AvisarAutocierreTickets", () => {
	it("avisa 2 días antes usando la ventana de 5 a 7 días y clave por ticket y resueltoEn", async () => {
		const ahora = new Date("2026-12-28T12:00:00.000Z");
		const resueltoEn = new Date(ahora.getTime() - 5 * DIA_MS);
		const repo = {
			ticketsPorAutocerrar: mock(async () => [
				{
					id: 42,
					organizacionId: 10,
					numero: 7,
					titulo: "Consulta",
					proyectoId: 5,
					creadoPorId: 20,
					resueltoEn,
				},
			]),
			clienteActivoParaTicket: mock(async () => true),
		};
		const notificador = { notificar: mock(async () => {}) };

		await new AvisarAutocierreTickets(
			repo as never,
			notificador as never,
			"https://app.cosmoflow.dev",
		).ejecutar(ahora);

		expect(repo.ticketsPorAutocerrar).toHaveBeenCalledWith(
			new Date(ahora.getTime() - 5 * DIA_MS),
			new Date(ahora.getTime() - 7 * DIA_MS),
		);
		expect(notificador.notificar).toHaveBeenCalledWith({
			evento: "ticketAutocierre",
			usuarioIds: [20],
			organizacionId: null,
			clave: `ticketAutocierre:42:${resueltoEn.toISOString()}`,
			aviso: {
				asunto: "Tu ticket #7 se cerrará pronto: Consulta",
				texto:
					"Tu ticket #7 «Consulta» lleva resuelto varios días y se cerrará automáticamente en 2 días si no respondes.",
				enlace: "https://app.cosmoflow.dev/organizaciones/10/tickets/42",
				destino: { tipo: "ticket", id: 42 },
			},
		});
	});

	it("no avisa si el cliente fue revocado o perdió acceso al proyecto", async () => {
		const ahora = new Date("2026-12-28T12:00:00.000Z");
		const repo = {
			ticketsPorAutocerrar: mock(async () => [
				{
					id: 42,
					organizacionId: 10,
					numero: 7,
					titulo: "Consulta",
					proyectoId: 5,
					creadoPorId: 20,
					resueltoEn: new Date(ahora.getTime() - 5 * DIA_MS),
				},
			]),
			clienteActivoParaTicket: mock(async () => false),
		};
		const notificador = { notificar: mock(async () => {}) };

		await new AvisarAutocierreTickets(
			repo as never,
			notificador as never,
			"https://app.cosmoflow.dev",
		).ejecutar(ahora);

		expect(notificador.notificar).not.toHaveBeenCalled();
	});

	it("genera una clave distinta cuando el ticket se reabre y vuelve a resolverse", async () => {
		const ahora = new Date("2026-12-28T12:00:00.000Z");
		const primero = new Date(ahora.getTime() - 5 * DIA_MS);
		const segundo = new Date(ahora.getTime() - 5 * DIA_MS + 1000);
		const repo = {
			ticketsPorAutocerrar: mock()
				.mockResolvedValueOnce([
					{
						id: 42,
						organizacionId: 10,
						numero: 7,
						titulo: "Consulta",
						proyectoId: null,
						creadoPorId: 20,
						resueltoEn: primero,
					},
				])
				.mockResolvedValueOnce([
					{
						id: 42,
						organizacionId: 10,
						numero: 7,
						titulo: "Consulta",
						proyectoId: null,
						creadoPorId: 20,
						resueltoEn: segundo,
					},
				]),
			clienteActivoParaTicket: mock(async () => true),
		};
		const notificador = { notificar: mock(async () => {}) };
		const servicio = new AvisarAutocierreTickets(
			repo as never,
			notificador as never,
			"https://app.cosmoflow.dev",
		);

		await servicio.ejecutar(ahora);
		await servicio.ejecutar(ahora);

		const claves = notificador.notificar.mock.calls.map(
			(c) => (c[0] as { clave: string }).clave,
		);
		expect(claves).toEqual([
			`ticketAutocierre:42:${primero.toISOString()}`,
			`ticketAutocierre:42:${segundo.toISOString()}`,
		]);
	});
});
