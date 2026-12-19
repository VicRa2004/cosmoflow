import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type {
	CanalCambios,
	DestinatariosRepository,
} from "../../domain/Cambios";

const EVENTOS_NOTA = [
	"nota.creada",
	"nota.actualizada",
	"nota.eliminada",
	"nota.restaurada",
	"nota.eliminadaDefinitivo",
	"nota.importadas",
	"nota.carpetaCambiada",
];

interface PayloadNota {
	usuarioId: number;
	organizacionId: number | null;
	organizacionAnteriorId?: number | null;
}

interface PayloadNotasMovidas {
	organizacionAnteriorId: number;
	usuarioIds: number[];
}

/**
 * Avisa a quien puede ver la nota (o carpeta): personal → dueño; compartida →
 * miembros de su organización. Al mover entre sitios, avisa a antes y después.
 */
export class DifundirCambiosNotas {
	constructor(
		private readonly eventBus: EventBus,
		private readonly destinatarios: DestinatariosRepository,
		private readonly canal: CanalCambios,
	) {}

	suscribir(): void {
		for (const nombre of EVENTOS_NOTA) {
			this.eventBus.subscribe(nombre, async (event) => {
				const { usuarioId, organizacionId, organizacionAnteriorId } =
					event.data as PayloadNota;
				const destino = await this.destinatariosDe(organizacionId, usuarioId);
				if (organizacionAnteriorId !== undefined) {
					const anteriores = await this.destinatariosDe(
						organizacionAnteriorId,
						usuarioId,
					);
					this.canal.enviar([...destino, ...anteriores], { recurso: "notas" });
					return;
				}
				this.canal.enviar(destino, { recurso: "notas" });
			});
		}

		this.eventBus.subscribe("nota.movidas", async (event) => {
			const { organizacionAnteriorId, usuarioIds } =
				event.data as PayloadNotasMovidas;
			const anteriores = await this.destinatarios.deOrganizacion(
				organizacionAnteriorId,
			);
			this.canal.enviar([...anteriores, ...usuarioIds], { recurso: "notas" });
		});
	}

	private async destinatariosDe(
		organizacionId: number | null,
		usuarioId: number,
	): Promise<number[]> {
		return organizacionId !== null
			? this.destinatarios.deOrganizacion(organizacionId)
			: [usuarioId];
	}
}
