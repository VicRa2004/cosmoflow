import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type {
	CanalCambios,
	DestinatariosRepository,
} from "../../domain/Cambios";

// Contrato con `tarea`: el nombre del evento y su `data.tareaId`.
const EVENTOS_TAREA = [
	"tarea.creada",
	"tarea.actualizada",
	"tarea.estadoCambiado",
	"tarea.responsablesAsignados",
	"tarea.comentada",
	"tarea.movida",
	"tarea.eliminada",
	"tarea.restaurada",
];

/** Cada cambio de una tarea avisa a quien la puede ver para que refresque sus listas. */
export class DifundirCambiosTareas {
	constructor(
		private readonly eventBus: EventBus,
		private readonly destinatarios: DestinatariosRepository,
		private readonly canal: CanalCambios,
	) {}

	suscribir(): void {
		for (const nombre of EVENTOS_TAREA) {
			this.eventBus.subscribe(nombre, async (event) => {
				const { tareaId } = event.data as { tareaId: number };
				this.canal.enviar(await this.destinatarios.deTarea(tareaId), {
					recurso: "tareas",
				});
			});
		}
	}
}
