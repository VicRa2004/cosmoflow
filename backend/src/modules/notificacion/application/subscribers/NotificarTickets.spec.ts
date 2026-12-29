import { describe, expect, it, mock } from "bun:test";
import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";
import type { TicketNotificable } from "../../domain/repository/NotificacionRepository";
import { NotificarTickets } from "./NotificarTickets";

const baseTicket = (
	extra: Partial<TicketNotificable> = {},
): TicketNotificable => ({
	id: 42,
	organizacionId: 10,
	numero: 7,
	titulo: "Error en login",
	estado: "abierto",
	proyectoId: 5,
	creadoPorId: 20,
	asignadoAId: null,
	resueltoEn: null,
	...extra,
});

function preparar(
	opciones: {
		ticket?: TicketNotificable | null;
		mensaje?: { interno: boolean; autorId: number | null } | null;
		staff?: number[];
		tienePermiso?: boolean;
		clienteActivo?: boolean;
	} = {},
) {
	const handlers: Record<string, (e: DomainEvent) => Promise<void>> = {};
	const eventBus = {
		subscribe: (nombre: string, h: (e: DomainEvent) => Promise<void>) => {
			handlers[nombre] = h;
		},
	};
	const repo = {
		ticket: mock(async () =>
			opciones.ticket === undefined ? baseTicket() : opciones.ticket,
		),
		mensajeTicket: mock(async () =>
			opciones.mensaje === undefined
				? { interno: false, autorId: 1 }
				: opciones.mensaje,
		),
		staffTickets: mock(async () => opciones.staff ?? [1, 2]),
		tienePermisoTickets: mock(async () => opciones.tienePermiso ?? true),
		clienteActivoParaTicket: mock(async () => opciones.clienteActivo ?? true),
	};
	const notificador = { notificar: mock(async () => {}) };
	new NotificarTickets(
		eventBus as never,
		repo as never,
		notificador as never,
		"https://app.cosmoflow.dev",
	).suscribir();

	const emitir = (eventName: string, data: unknown, usuarioId?: number) =>
		handlers[eventName]?.({
			eventName,
			occurredOn: new Date("2026-12-28T12:00:00.000Z"),
			data,
			meta: usuarioId === undefined ? undefined : { usuarioId },
		} as DomainEvent);

	const llamadas = () =>
		notificador.notificar.mock.calls.map(
			(c) =>
				c[0] as {
					evento: string;
					usuarioIds: number[];
					organizacionId: number | null;
					actorId?: number;
					clave: string;
					aviso: {
						asunto: string;
						texto: string;
						enlace: string;
						destino?: { tipo: string; id: number };
					};
				},
		);

	return { repo, notificador, emitir, llamadas };
}

describe("NotificarTickets", () => {
	it("ticket nuevo en proyecto avisa al staff del proyecto con enlace y destino ticket", async () => {
		const { repo, emitir, llamadas } = preparar({ staff: [1, 2] });
		await emitir(
			"ticket.creado",
			{
				ticketId: 42,
				organizacionId: 10,
				numero: 7,
				proyectoId: 5,
				creadoPorId: 20,
				actorTipo: "cliente",
			},
			20,
		);

		expect(repo.staffTickets).toHaveBeenCalledWith(10, 5);
		expect(llamadas()).toEqual([
			expect.objectContaining({
				evento: "ticketNuevo",
				usuarioIds: [1, 2],
				organizacionId: 10,
				actorId: 20,
				aviso: expect.objectContaining({
					asunto: "Nuevo ticket #7: Error en login",
					enlace: "https://app.cosmoflow.dev/organizaciones/10/tickets/42",
					destino: { tipo: "ticket", id: 42 },
				}),
			}),
		]);
	});

	it("ticket general sin proyecto consulta staffTickets con proyectoId null", async () => {
		const { repo, emitir, llamadas } = preparar({
			ticket: baseTicket({ proyectoId: null }),
			staff: [1],
		});
		await emitir("ticket.creado", { ticketId: 42 }, 20);
		expect(repo.staffTickets).toHaveBeenCalledWith(10, null);
		expect(llamadas()[0]?.usuarioIds).toEqual([1]);
	});

	it("ticket asignado avisa solo si el asignado tiene permiso de tickets", async () => {
		const conPermiso = preparar({ tienePermiso: true });
		await conPermiso.emitir(
			"ticket.asignado",
			{ ticketId: 42, organizacionId: 10, asignadoAId: 3, anteriorId: null },
			1,
		);
		expect(conPermiso.llamadas()).toEqual([
			expect.objectContaining({
				evento: "ticketAsignado",
				usuarioIds: [3],
				organizacionId: 10,
				actorId: 1,
			}),
		]);

		const sinPermiso = preparar({ tienePermiso: false });
		await sinPermiso.emitir(
			"ticket.asignado",
			{ ticketId: 42, organizacionId: 10, asignadoAId: 9, anteriorId: null },
			1,
		);
		expect(sinPermiso.notificador.notificar).not.toHaveBeenCalled();
	});

	it("respuesta del cliente avisa al asignado con permiso; sin asignado, al staff del proyecto", async () => {
		const asignado = preparar({
			ticket: baseTicket({ asignadoAId: 3 }),
			tienePermiso: true,
			staff: [1, 2],
		});
		await asignado.emitir(
			"ticket.respondido",
			{
				ticketId: 42,
				organizacionId: 10,
				mensajeId: 100,
				autorId: 20,
				autorTipo: "cliente",
				interno: false,
				estadoAnterior: "resuelto",
			},
			20,
		);
		expect(asignado.llamadas()[0]).toMatchObject({
			evento: "ticketRespuesta",
			usuarioIds: [3],
			organizacionId: 10,
			actorId: 20,
			aviso: expect.objectContaining({
				texto: expect.stringContaining("reabrió"),
			}),
		});

		const sinAsignar = preparar({
			ticket: baseTicket({ asignadoAId: null }),
			staff: [1, 2],
		});
		await sinAsignar.emitir(
			"ticket.respondido",
			{
				ticketId: 42,
				organizacionId: 10,
				mensajeId: 101,
				autorId: 20,
				autorTipo: "cliente",
				interno: false,
				estadoAnterior: "esperando_cliente",
			},
			20,
		);
		expect(sinAsignar.llamadas()[0]?.usuarioIds).toEqual([1, 2]);
	});

	it("respuesta pública del equipo avisa al cliente sin actorId ni organizacionId ni datos internos", async () => {
		const { emitir, llamadas } = preparar({
			ticket: baseTicket({ asignadoAId: 3 }),
			mensaje: { interno: false, autorId: 1 },
			clienteActivo: true,
		});
		await emitir(
			"ticket.respondido",
			{
				ticketId: 42,
				organizacionId: 10,
				mensajeId: 55,
				autorId: 1,
				autorTipo: "equipo",
				interno: false,
				estadoAnterior: "abierto",
			},
			1,
		);

		const [aviso] = llamadas();
		expect(aviso).toMatchObject({
			evento: "ticketRespuesta",
			usuarioIds: [20],
			organizacionId: null,
			aviso: {
				asunto: "Nueva respuesta en ticket #7: Error en login",
				enlace: "https://app.cosmoflow.dev/organizaciones/10/tickets/42",
				destino: { tipo: "ticket", id: 42 },
			},
		});
		expect(aviso?.actorId).toBeUndefined();
		expect(aviso?.aviso.texto).not.toMatch(
			/interno|tarea|asignad|responsable/i,
		);
	});

	it("nota interna nunca avisa ni por flag en el evento ni por estado real en BD", async () => {
		const porEvento = preparar({ mensaje: { interno: false, autorId: 1 } });
		await porEvento.emitir(
			"ticket.respondido",
			{
				ticketId: 42,
				organizacionId: 10,
				mensajeId: 56,
				autorId: 1,
				autorTipo: "equipo",
				interno: true,
				estadoAnterior: "abierto",
			},
			1,
		);
		expect(porEvento.notificador.notificar).not.toHaveBeenCalled();
		expect(porEvento.repo.mensajeTicket).not.toHaveBeenCalled();

		const porBd = preparar({ mensaje: { interno: true, autorId: 1 } });
		await porBd.emitir(
			"ticket.respondido",
			{
				ticketId: 42,
				organizacionId: 10,
				mensajeId: 57,
				autorId: 1,
				autorTipo: "equipo",
				interno: false,
				estadoAnterior: "abierto",
			},
			1,
		);
		expect(porBd.notificador.notificar).not.toHaveBeenCalled();
	});

	it("cliente revocado o sin acceso al proyecto no recibe respuesta ni cambios de estado", async () => {
		const resp = preparar({ clienteActivo: false });
		await resp.emitir(
			"ticket.respondido",
			{
				ticketId: 42,
				organizacionId: 10,
				mensajeId: 58,
				autorId: 1,
				autorTipo: "equipo",
				interno: false,
				estadoAnterior: "abierto",
			},
			1,
		);
		expect(resp.notificador.notificar).not.toHaveBeenCalled();

		const estado = preparar({ clienteActivo: false });
		await estado.emitir(
			"ticket.estadoCambiado",
			{ ticketId: 42, anterior: "en_progreso", nuevo: "resuelto" },
			1,
		);
		expect(estado.notificador.notificar).not.toHaveBeenCalled();
	});

	it("cambio a resuelto/cerrado avisa al cliente salvo si fue su propia acción; reapertura avisa al staff", async () => {
		const resuelto = preparar();
		await resuelto.emitir(
			"ticket.estadoCambiado",
			{ ticketId: 42, anterior: "en_progreso", nuevo: "resuelto" },
			1,
		);
		expect(resuelto.llamadas()[0]).toMatchObject({
			evento: "ticketEstado",
			usuarioIds: [20],
			organizacionId: null,
		});
		expect(resuelto.llamadas()[0]?.actorId).toBeUndefined();

		const cerradoPropio = preparar();
		await cerradoPropio.emitir(
			"ticket.estadoCambiado",
			{ ticketId: 42, anterior: "resuelto", nuevo: "cerrado" },
			20,
		);
		expect(cerradoPropio.notificador.notificar).not.toHaveBeenCalled();

		const autocerrado = preparar();
		await autocerrado.emitir("ticket.estadoCambiado", {
			ticketId: 42,
			anterior: "resuelto",
			nuevo: "cerrado",
		});
		expect(autocerrado.llamadas()[0]).toMatchObject({
			evento: "ticketEstado",
			usuarioIds: [20],
			organizacionId: null,
		});

		const reabierto = preparar({
			ticket: baseTicket({ asignadoAId: 3 }),
			tienePermiso: true,
		});
		await reabierto.emitir(
			"ticket.estadoCambiado",
			{ ticketId: 42, anterior: "cerrado", nuevo: "en_progreso" },
			20,
		);
		expect(reabierto.llamadas()[0]).toMatchObject({
			evento: "ticketEstado",
			usuarioIds: [3],
			organizacionId: 10,
			actorId: 20,
		});
	});
});
