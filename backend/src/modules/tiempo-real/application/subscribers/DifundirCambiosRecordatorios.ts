import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type {
	CanalCambios,
	DestinatariosRepository,
} from "../../domain/Cambios";

const EVENTOS_RECORDATORIO = [
	"recordatorio.creado",
	"recordatorio.actualizado",
	"recordatorio.estadoCambiado",
	"recordatorio.eliminado",
	"recordatorio.restaurado",
	"recordatorio.eliminadoDefinitivo",
];

interface PayloadRecordatorio {
	usuarioId: number;
	organizacionId: number | null;
	paraTodos: boolean;
	destinatarioIds: number[];
	paraTodosAnterior?: boolean;
	destinatarioIdsAnteriores?: number[];
}

interface PayloadRecordatorioDisparado {
	usuarioId?: number;
	organizacionId: number | null;
	usuarioIds: number[];
}

/**
 * Avisa al dueño o a los destinatarios reales (creador, destinatarios y admins
 * en recordatorios de organización).
 */
export class DifundirCambiosRecordatorios {
	constructor(
		private readonly eventBus: EventBus,
		private readonly destinatarios: DestinatariosRepository,
		private readonly canal: CanalCambios,
	) {}

	suscribir(): void {
		for (const nombre of EVENTOS_RECORDATORIO) {
			this.eventBus.subscribe(nombre, async (event) => {
				const {
					usuarioId,
					organizacionId,
					paraTodos,
					destinatarioIds,
					paraTodosAnterior,
					destinatarioIdsAnteriores,
				} = event.data as PayloadRecordatorio;

				if (organizacionId === null) {
					this.canal.enviar([usuarioId], { recurso: "recordatorios" });
					return;
				}
				if (paraTodos || paraTodosAnterior) {
					const miembros =
						await this.destinatarios.deOrganizacion(organizacionId);
					this.canal.enviar([usuarioId, ...miembros], {
						recurso: "recordatorios",
					});
					return;
				}
				const admins =
					await this.destinatarios.adminsDeOrganizacion(organizacionId);
				this.canal.enviar(
					[
						usuarioId,
						...destinatarioIds,
						...(destinatarioIdsAnteriores ?? []),
						...admins,
					],
					{ recurso: "recordatorios" },
				);
			});
		}

		this.eventBus.subscribe("recordatorio.disparado", async (event) => {
			const { usuarioId, organizacionId, usuarioIds } =
				event.data as PayloadRecordatorioDisparado;
			if (organizacionId === null) {
				const destino =
					usuarioId !== undefined ? [...usuarioIds, usuarioId] : usuarioIds;
				this.canal.enviar(destino, { recurso: "recordatorios" });
				return;
			}
			const admins =
				await this.destinatarios.adminsDeOrganizacion(organizacionId);
			const destino = [
				...usuarioIds,
				...(usuarioId !== undefined ? [usuarioId] : []),
				...admins,
			];
			this.canal.enviar(destino, { recurso: "recordatorios" });
		});
	}
}
