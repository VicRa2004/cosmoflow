import type { Mensaje, Ticket } from "../domain/repository/TicketRepository";
import type { MensajeTicketDto, TicketDto } from "./dtos/TicketDto";
import type { Actor } from "./services/AccesoTickets";

const fecha = (d: Date | null) => d?.toISOString() ?? null;

/** Lista blanca: al cliente solo se le añade lo que aparece aquí antes del `if`. */
export function aTicketDto(ticket: Ticket, actor: Actor): TicketDto {
	const dto: TicketDto = {
		id: ticket.id,
		organizacionId: ticket.organizacionId,
		numero: ticket.numero,
		titulo: ticket.titulo,
		descripcion: ticket.descripcion,
		tipo: ticket.tipo,
		prioridad: ticket.prioridad,
		estado: ticket.estado,
		proyecto: ticket.proyecto,
		createdAt: ticket.createdAt.toISOString(),
		resueltoEn: fecha(ticket.resueltoEn),
		cerradoEn: fecha(ticket.cerradoEn),
	};
	if (actor.tipo === "cliente") return dto;
	return {
		...dto,
		categoria: ticket.categoria,
		creadoPor: ticket.creadoPor,
		asignadoA: ticket.asignadoA,
		primeraRespuestaEn: fecha(ticket.primeraRespuestaEn),
	};
}

export const aMensajeDto = (m: Mensaje, actor: Actor): MensajeTicketDto => ({
	id: m.id,
	contenido: m.contenido,
	createdAt: m.createdAt.toISOString(),
	autor: m.autor?.nombre ?? null,
	esPropio: m.autor?.id === actor.usuarioId,
	...(actor.tipo === "equipo" && { interno: m.interno }),
});
