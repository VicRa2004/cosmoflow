import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import type { TareasTicket } from "@/modules/tarea";
import { TicketInvalidoError } from "../../domain/error/TicketInvalidoError";
import { TicketNoEncontradoError } from "../../domain/error/TicketNoEncontradoError";
import type {
	Ticket,
	TicketRepository,
} from "../../domain/repository/TicketRepository";
import type { AccesoTickets } from "../services/AccesoTickets";

export interface DestinoConversion {
	proyectoId?: number;
	equipoId?: number;
	organizacionId?: number;
}

/** Solo `tickets:gestionar`, y sobre tareas que quien lo hace puede ver o crear. */
export class TareasTicketUseCases {
	constructor(
		private readonly acceso: AccesoTickets,
		private readonly repo: TicketRepository,
		private readonly tareas: TareasTicket,
		private readonly uow: UnitOfWork,
		private readonly appUrl: string,
	) {}

	/** Crea la tarea en el proyecto del ticket (o en el destino indicado) y la vincula. */
	async convertir(
		usuarioId: number,
		organizacionId: number,
		ticketId: number,
		destino: DestinoConversion,
	): Promise<{ tareaId: number }> {
		const actor = await this.acceso.gestor(usuarioId, organizacionId);
		const ticket = await this.acceso.ticket(actor, ticketId);
		const en = await this.destino(ticket, destino);
		// El contenido no copia texto del cliente: solo el enlace.
		const contenido = `[Ticket #${ticket.numero}](${this.appUrl}/organizaciones/${organizacionId}/tickets/${ticketId})`;
		return this.uow.ejecutar(async () => {
			const tareaId = await this.tareas.crear(usuarioId, organizacionId, en, {
				titulo: ticket.titulo,
				contenido,
				prioridad: ticket.prioridad,
			});
			await this.enlazar(usuarioId, ticket, tareaId);
			return { tareaId };
		});
	}

	async vincular(
		usuarioId: number,
		organizacionId: number,
		ticketId: number,
		tareaId: number,
	): Promise<void> {
		const actor = await this.acceso.gestor(usuarioId, organizacionId);
		const ticket = await this.acceso.ticket(actor, ticketId);
		const tarea = await this.tareas.ver(usuarioId, tareaId);
		if (tarea?.organizacionId !== organizacionId) {
			throw new TicketNoEncontradoError("Tarea no encontrada");
		}
		await this.uow.ejecutar(() => this.enlazar(usuarioId, ticket, tareaId));
	}

	async desvincular(
		usuarioId: number,
		organizacionId: number,
		ticketId: number,
		tareaId: number,
	): Promise<void> {
		const actor = await this.acceso.gestor(usuarioId, organizacionId);
		await this.acceso.ticket(actor, ticketId);
		const visible = await this.tareas.ver(usuarioId, tareaId);
		await this.uow.ejecutar(async () => {
			if (!visible || !(await this.repo.desvincular(ticketId, tareaId))) {
				throw new TicketNoEncontradoError("Tarea no encontrada");
			}
			await this.repo.registrarEventos(ticketId, usuarioId, [
				{ tipo: "tarea_desvinculada", datos: { tareaId } },
			]);
		});
	}

	/** Con el proyecto borrado, el ticket se trata como uno sin proyecto. */
	private async destino(ticket: Ticket, pedido: DestinoConversion) {
		const { proyectoId, equipoId, organizacionId } = pedido;
		const indicados = [proyectoId, equipoId, organizacionId].filter(
			(d) => d !== undefined,
		).length;
		const borrado =
			ticket.proyecto !== null &&
			(await this.repo.proyectoBorrado(ticket.proyecto.id));
		if (ticket.proyecto && !borrado) {
			if (indicados > 0) {
				throw new TicketInvalidoError(
					"La tarea de este ticket va en su proyecto: no indiques destino",
				);
			}
			return { proyectoId: ticket.proyecto.id };
		}
		if (indicados === 1) {
			if (proyectoId) return { proyectoId };
			if (equipoId) return { equipoId };
			if (organizacionId) return { organizacionId };
		}
		throw new TicketInvalidoError(
			borrado
				? "El proyecto del ticket se borró: indica un destino (proyecto, equipo u organización)"
				: "Un ticket sin proyecto necesita un destino: proyecto, equipo u organización",
		);
	}

	private async enlazar(usuarioId: number, ticket: Ticket, tareaId: number) {
		if (await this.repo.vincular(ticket.organizacionId, ticket.id, tareaId)) {
			await this.repo.registrarEventos(ticket.id, usuarioId, [
				{ tipo: "tarea_vinculada", datos: { tareaId } },
			]);
		}
	}
}
