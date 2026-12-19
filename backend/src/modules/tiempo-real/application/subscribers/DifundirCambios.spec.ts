import { describe, expect, it, mock } from "bun:test";
import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";
import type {
	EventBus,
	EventHandler,
} from "@/core/shared/domain/events/EventBus";
import type {
	CanalCambios,
	DestinatariosRepository,
} from "../../domain/Cambios";
import { DifundirCambiosNotas } from "./DifundirCambiosNotas";
import { DifundirCambiosNotificaciones } from "./DifundirCambiosNotificaciones";
import { DifundirCambiosRecordatorios } from "./DifundirCambiosRecordatorios";

function crearBus() {
	const handlers = new Map<string, EventHandler[]>();
	const eventBus: EventBus = {
		publish: async () => {},
		publishAll: async () => {},
		subscribe(eventName, handler) {
			const lista = handlers.get(eventName) ?? [];
			lista.push(handler);
			handlers.set(eventName, lista);
		},
	};
	const emitir = async (eventName: string, data: unknown) => {
		const event: DomainEvent = { eventName, data, occurredOn: new Date() };
		for (const h of handlers.get(eventName) ?? []) await h(event);
	};
	return { eventBus, emitir };
}

describe("DifundirCambios (notificaciones, notas y recordatorios)", () => {
	it("notificaciones: avisa solo al dueño en creada, leida y todasLeidas", async () => {
		const { eventBus, emitir } = crearBus();
		const enviar = mock(() => {});
		const canal: CanalCambios = { enviar };
		new DifundirCambiosNotificaciones(eventBus, canal).suscribir();

		await emitir("notificacion.creada", { notificacionId: 1, usuarioId: 5 });
		await emitir("notificacion.leida", { notificacionId: 1, usuarioId: 6 });
		await emitir("notificacion.todasLeidas", { usuarioId: 7 });

		expect(enviar).toHaveBeenNthCalledWith(1, [5], {
			recurso: "notificaciones",
		});
		expect(enviar).toHaveBeenNthCalledWith(2, [6], {
			recurso: "notificaciones",
		});
		expect(enviar).toHaveBeenNthCalledWith(3, [7], {
			recurso: "notificaciones",
		});
	});

	it("notas: personal avisa al dueño, compartida a la organización y movida a antes y después", async () => {
		const { eventBus, emitir } = crearBus();
		const enviar = mock(() => {});
		const destinatarios: DestinatariosRepository = {
			deTarea: mock(async () => []),
			deOrganizacion: mock(async (orgId) =>
				orgId === 10 ? [1, 2] : orgId === 20 ? [3, 4] : [],
			),
			adminsDeOrganizacion: mock(async () => []),
		};
		new DifundirCambiosNotas(eventBus, destinatarios, { enviar }).suscribir();

		await emitir("nota.creada", {
			notaId: 1,
			usuarioId: 9,
			organizacionId: null,
		});
		expect(enviar).toHaveBeenLastCalledWith([9], { recurso: "notas" });

		await emitir("nota.actualizada", {
			notaId: 2,
			usuarioId: 9,
			organizacionId: 10,
		});
		expect(enviar).toHaveBeenLastCalledWith([1, 2], { recurso: "notas" });

		await emitir("nota.eliminadaDefinitivo", {
			notaId: 2,
			usuarioId: 9,
			organizacionId: 10,
		});
		expect(enviar).toHaveBeenLastCalledWith([1, 2], { recurso: "notas" });

		await emitir("nota.carpetaCambiada", {
			carpetaId: 5,
			usuarioId: 9,
			organizacionId: 10,
		});
		expect(enviar).toHaveBeenLastCalledWith([1, 2], { recurso: "notas" });

		await emitir("nota.actualizada", {
			notaId: 3,
			usuarioId: 9,
			organizacionId: 20,
			organizacionAnteriorId: 10,
		});
		expect(enviar).toHaveBeenLastCalledWith([3, 4, 1, 2], { recurso: "notas" });

		await emitir("nota.movidas", {
			organizacionAnteriorId: 10,
			usuarioIds: [8],
		});
		expect(enviar).toHaveBeenLastCalledWith([1, 2, 8], { recurso: "notas" });
	});

	it("recordatorios: respeta personal, destinatarios reales, cambio de destinatarios, paraTodos y disparado", async () => {
		const { eventBus, emitir } = crearBus();
		const enviar = mock(() => {});
		const destinatarios: DestinatariosRepository = {
			deTarea: mock(async () => []),
			deOrganizacion: mock(async () => [1, 2, 3, 4]),
			adminsDeOrganizacion: mock(async () => [1]),
		};
		new DifundirCambiosRecordatorios(eventBus, destinatarios, {
			enviar,
		}).suscribir();

		await emitir("recordatorio.creado", {
			recordatorioId: 1,
			usuarioId: 9,
			organizacionId: null,
			paraTodos: false,
			destinatarioIds: [],
		});
		expect(enviar).toHaveBeenLastCalledWith([9], { recurso: "recordatorios" });

		await emitir("recordatorio.creado", {
			recordatorioId: 2,
			usuarioId: 2,
			organizacionId: 10,
			paraTodos: false,
			destinatarioIds: [3],
		});
		expect(enviar).toHaveBeenLastCalledWith([2, 3, 1], {
			recurso: "recordatorios",
		});

		await emitir("recordatorio.actualizado", {
			recordatorioId: 2,
			usuarioId: 2,
			organizacionId: 10,
			paraTodos: false,
			destinatarioIds: [4],
			paraTodosAnterior: false,
			destinatarioIdsAnteriores: [3],
		});
		expect(enviar).toHaveBeenLastCalledWith([2, 4, 3, 1], {
			recurso: "recordatorios",
		});

		await emitir("recordatorio.eliminado", {
			recordatorioId: 3,
			usuarioId: 2,
			organizacionId: 10,
			paraTodos: true,
			destinatarioIds: [],
		});
		expect(enviar).toHaveBeenLastCalledWith([2, 1, 2, 3, 4], {
			recurso: "recordatorios",
		});

		await emitir("recordatorio.disparado", {
			recordatorioId: 4,
			usuarioId: 2,
			organizacionId: 10,
			usuarioIds: [3],
		});
		expect(enviar).toHaveBeenLastCalledWith([3, 2, 1], {
			recurso: "recordatorios",
		});
	});
});
