import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { AuditoriaRepository } from "../../domain/repository/AuditoriaRepository";

// Eventos de refresco en tiempo real (notificaciones, notas y recordatorios)
// que antes no se auditaban y no deben llenar la tabla con autoguardados o avisos.
const EVENTOS_EXCLUIDOS = new Set([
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
]);

/** Guarda cada evento de dominio con el actor y la petición que lo originaron. */
export class RegistrarAuditoria {
	constructor(
		private readonly eventBus: EventBus,
		private readonly auditoria: AuditoriaRepository,
	) {}

	public suscribir(): void {
		this.eventBus.subscribe("*", async (event) => {
			if (EVENTOS_EXCLUIDOS.has(event.eventName)) return;
			await this.auditoria.guardar({
				evento: event.eventName,
				datos: event.data,
				usuarioId: event.meta?.usuarioId ?? null,
				requestId: event.meta?.requestId ?? null,
				tokenPersonalId: event.meta?.tokenPersonalId ?? null,
				clienteNombre: event.meta?.clienteNombre ?? null,
				ocurridoEn: event.occurredOn,
			});
		});
	}
}
