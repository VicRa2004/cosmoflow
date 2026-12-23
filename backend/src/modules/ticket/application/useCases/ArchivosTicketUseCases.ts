import type { ArchivosTicket, ArchivoTicket } from "@/modules/adjunto";
import { TicketConflictoError } from "../../domain/error/TicketConflictoError";
import { TicketNoEncontradoError } from "../../domain/error/TicketNoEncontradoError";
import type { TicketRepository } from "../../domain/repository/TicketRepository";
import type { ArchivoTicketDto } from "../dtos/TicketDto";
import type { AccesoTickets } from "../services/AccesoTickets";

const aDto = (
	organizacionId: number,
	ticketId: number,
	{ autor, createdAt, ...archivo }: ArchivoTicket,
): ArchivoTicketDto => ({
	...archivo,
	url: `/api/organizaciones/${organizacionId}/tickets/${ticketId}/archivos/${archivo.id}`,
	autor: autor.nombre,
	createdAt: createdAt.toISOString(),
});

/** Archivos del ticket: el cliente no ve ni baja los de notas internas. */
export class ArchivosTicketUseCases {
	constructor(
		private readonly acceso: AccesoTickets,
		private readonly repo: TicketRepository,
		private readonly archivos: ArchivosTicket,
	) {}

	async listar(
		usuarioId: number,
		organizacionId: number,
		ticketId: number,
	): Promise<ArchivoTicketDto[]> {
		const actor = await this.acceso.actor(usuarioId, organizacionId);
		await this.acceso.ticket(actor, ticketId);
		const archivos = await this.archivos.listar(
			ticketId,
			actor.tipo === "cliente",
		);
		return archivos.map((a) => aDto(organizacionId, ticketId, a));
	}

	/** El cliente adjunta al ticket o a un mensaje suyo, mientras no esté cerrado. */
	async subir(
		usuarioId: number,
		organizacionId: number,
		ticketId: number,
		archivo: { nombre: string; datos: Uint8Array },
		mensajeId?: number,
	): Promise<ArchivoTicketDto> {
		const actor = await this.acceso.participante(usuarioId, organizacionId);
		const ticket = await this.acceso.ticket(actor, ticketId);
		if (actor.tipo === "cliente" && ticket.estado === "cerrado") {
			throw new TicketConflictoError("Reabre el ticket para adjuntar archivos");
		}
		if (mensajeId !== undefined) {
			const mensaje = await this.repo.buscarMensaje(ticketId, mensajeId);
			const suyo =
				mensaje && !mensaje.interno && mensaje.autor?.id === usuarioId;
			if (!mensaje || (actor.tipo === "cliente" && !suyo)) {
				throw new TicketNoEncontradoError("Mensaje no encontrado");
			}
		}
		const subido = await this.archivos.subir(
			usuarioId,
			{ ticketId, ticketMensajeId: mensajeId },
			archivo,
		);
		return aDto(organizacionId, ticketId, subido);
	}

	async descargar(
		usuarioId: number,
		organizacionId: number,
		ticketId: number,
		id: number,
	) {
		const actor = await this.acceso.actor(usuarioId, organizacionId);
		await this.acceso.ticket(actor, ticketId);
		return this.archivos.descargar(ticketId, id, actor.tipo === "cliente");
	}

	/** El cliente solo quita los que subió él. */
	async eliminar(
		usuarioId: number,
		organizacionId: number,
		ticketId: number,
		id: number,
	): Promise<void> {
		const actor = await this.acceso.participante(usuarioId, organizacionId);
		await this.acceso.ticket(actor, ticketId);
		const esCliente = actor.tipo === "cliente";
		await this.archivos.eliminar(
			ticketId,
			id,
			esCliente,
			esCliente ? usuarioId : undefined,
		);
	}
}
