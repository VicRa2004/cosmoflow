import { describe, expect, it, mock } from "bun:test";
import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";
import type {
	EventBus,
	EventHandler,
} from "@/core/shared/domain/events/EventBus";
import { RegistrarAuditoria } from "./RegistrarAuditoria";

const EVENTOS_EXCLUIDOS = [
	"notificacion.creada",
	"notificacion.leida",
	"notificacion.todasLeidas",
	"nota.creada",
	"nota.actualizada",
	"nota.eliminada",
	"nota.restaurada",
	"nota.eliminadaDefinitivo",
	"nota.importadas",
	"nota.carpetaCambiada",
	"nota.movidas",
	"recordatorio.creado",
	"recordatorio.actualizado",
	"recordatorio.estadoCambiado",
	"recordatorio.eliminado",
	"recordatorio.restaurado",
	"recordatorio.eliminadoDefinitivo",
];

function preparar() {
	let handler: EventHandler | undefined;
	const eventBus: EventBus = {
		publish: async () => {},
		publishAll: async () => {},
		subscribe(eventName, h) {
			if (eventName === "*") handler = h;
		},
	};
	const guardar = mock(async () => {});
	new RegistrarAuditoria(eventBus, {
		guardar,
		buscar: mock(),
	} as never).suscribir();
	const emitir = async (
		eventName: string,
		data: unknown = {},
		meta: DomainEvent["meta"] = { usuarioId: 7, requestId: "req-1" },
	) => {
		const event: DomainEvent = {
			eventName,
			data,
			occurredOn: new Date("2026-12-19T12:00:00.000Z"),
			meta,
		};
		await handler?.(event);
	};
	return { guardar, emitir };
}

describe("RegistrarAuditoria", () => {
	it("excluye los eventos nuevos de tiempo real añadidos en #384", async () => {
		const { guardar, emitir } = preparar();

		for (const nombre of EVENTOS_EXCLUIDOS) {
			await emitir(nombre);
		}

		expect(guardar).not.toHaveBeenCalled();
	});

	it("sigue auditando los eventos que ya se registraban antes y persiste el origen del token/agente", async () => {
		const { guardar, emitir } = preparar();

		await emitir("usuario.eliminado", { id: 1 });
		await emitir(
			"tarea.creada",
			{ tareaId: 2 },
			{
				usuarioId: 7,
				requestId: "req-2",
				tokenPersonalId: 15,
				clienteNombre: "Claude Code",
			},
		);
		await emitir("recordatorio.disparado", { recordatorioId: 3 });

		expect(guardar).toHaveBeenCalledTimes(3);
		expect(guardar).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				evento: "usuario.eliminado",
				usuarioId: 7,
				requestId: "req-1",
				tokenPersonalId: null,
				clienteNombre: null,
			}),
		);
		expect(guardar).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				evento: "tarea.creada",
				tokenPersonalId: 15,
				clienteNombre: "Claude Code",
			}),
		);
		expect(guardar).toHaveBeenNthCalledWith(
			3,
			expect.objectContaining({ evento: "recordatorio.disparado" }),
		);
	});
});
