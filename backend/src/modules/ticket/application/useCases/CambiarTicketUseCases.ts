import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import { SinPermisoTicketError } from "../../domain/error/SinPermisoTicketError";
import { TicketConflictoError } from "../../domain/error/TicketConflictoError";
import { TicketInvalidoError } from "../../domain/error/TicketInvalidoError";
import {
	TicketAsignadoEvent,
	TicketEstadoCambiadoEvent,
	TicketRespondidoEvent,
} from "../../domain/event/TicketEventos";
import type {
	CambiosTicket,
	EventoTicket,
	Ticket,
	TicketRepository,
} from "../../domain/repository/TicketRepository";
import {
	DIAS_AUTOCIERRE,
	enPlazoDeReapertura,
	type EstadoTicket,
	fechasAl,
	haceDias,
	terminado,
} from "../../domain/Ticket";
import type {
	ActualizarTicketDto,
	MensajeTicketDto,
	TicketDto,
} from "../dtos/TicketDto";
import { aMensajeDto, aTicketDto } from "../mappers";
import type { AccesoTickets, Actor } from "../services/AccesoTickets";

const cambioDeEstado = (de: EstadoTicket, a: EstadoTicket): EventoTicket[] =>
	de === a ? [] : [{ tipo: "estado", datos: { de, a } }];

/** Estado, prioridad, categoría y asignado, con un evento por cada cambio. */
export class ActualizarTicketUseCase {
	constructor(
		private readonly acceso: AccesoTickets,
		private readonly repo: TicketRepository,
		private readonly uow: UnitOfWork,
		private readonly eventBus?: EventBus,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		id: number,
		dto: ActualizarTicketDto,
	): Promise<TicketDto> {
		const actor = await this.acceso.gestor(usuarioId, organizacionId);
		await this.uow.ejecutar(async () => {
			const ticket = await this.acceso.ticket(actor, id);
			const { cambios, eventos } = await this.diferencias(ticket, dto);
			if (eventos.length === 0) return;
			await this.repo.actualizar(id, cambios);
			await this.repo.registrarEventos(id, usuarioId, eventos);
			if (cambios.asignadoAId !== undefined && cambios.asignadoAId !== null) {
				await this.eventBus?.publish(
					new TicketAsignadoEvent({
						ticketId: id,
						organizacionId,
						asignadoAId: cambios.asignadoAId,
						anteriorId: ticket.asignadoA?.id ?? null,
					}),
				);
			}
			if (cambios.estado) {
				await this.eventBus?.publish(
					new TicketEstadoCambiadoEvent({
						ticketId: id,
						organizacionId,
						anterior: ticket.estado,
						nuevo: cambios.estado,
					}),
				);
			}
		});
		return aTicketDto(await this.acceso.ticket(actor, id), actor);
	}

	private async diferencias(ticket: Ticket, dto: ActualizarTicketDto) {
		const { estado, prioridad, categoriaId, asignadoAId } = dto;
		const cambios: CambiosTicket = {};
		const eventos: EventoTicket[] = [];
		if (estado && estado !== ticket.estado) {
			Object.assign(cambios, { estado }, fechasAl(estado, new Date()));
			eventos.push(...cambioDeEstado(ticket.estado, estado));
		}
		if (prioridad && prioridad !== ticket.prioridad) {
			cambios.prioridad = prioridad;
			eventos.push({
				tipo: "prioridad",
				datos: { de: ticket.prioridad, a: prioridad },
			});
		}
		const categoriaActual = ticket.categoria?.id ?? null;
		if (categoriaId !== undefined && categoriaId !== categoriaActual) {
			if (
				categoriaId !== null &&
				!(await this.repo.existeCategoria(ticket.organizacionId, categoriaId))
			) {
				throw new TicketInvalidoError("La categoría no existe");
			}
			cambios.categoriaId = categoriaId;
			eventos.push({
				tipo: "categoria",
				datos: { de: categoriaActual, a: categoriaId },
			});
		}
		const asignadoActual = ticket.asignadoA?.id ?? null;
		if (asignadoAId !== undefined && asignadoAId !== asignadoActual) {
			if (
				asignadoAId !== null &&
				!(await this.repo.esInterno(asignadoAId, ticket.organizacionId))
			) {
				throw new TicketInvalidoError(
					"Solo se puede asignar a un miembro del equipo",
				);
			}
			cambios.asignadoAId = asignadoAId;
			eventos.push({
				tipo: "asignado",
				datos: { de: asignadoActual, a: asignadoAId },
			});
		}
		return { cambios, eventos };
	}
}

/**
 * Mensaje público o nota interna. El público mueve el estado (equipo →
 * `esperando_cliente`, cliente → `en_progreso`); la nota no toca nada.
 */
export class ResponderTicketUseCase {
	constructor(
		private readonly acceso: AccesoTickets,
		private readonly repo: TicketRepository,
		private readonly uow: UnitOfWork,
		private readonly eventBus?: EventBus,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		id: number,
		{ contenido, interno = false }: { contenido: string; interno?: boolean },
	): Promise<MensajeTicketDto> {
		const actor = await this.acceso.participante(usuarioId, organizacionId);
		if (interno && actor.tipo === "cliente") throw new SinPermisoTicketError();

		const mensaje = await this.uow.ejecutar(async () => {
			const ticket = await this.acceso.ticket(actor, id);
			const ahora = new Date();
			if (
				actor.tipo === "cliente" &&
				terminado(ticket.estado) &&
				!enPlazoDeReapertura(ticket, ahora)
			) {
				throw new TicketConflictoError();
			}
			const mensaje = await this.repo.crearMensaje({
				ticketId: id,
				autorId: usuarioId,
				contenido,
				interno,
			});
			if (!interno) {
				await this.alResponder(actor, ticket, ahora);
				await this.eventBus?.publish(
					new TicketRespondidoEvent({
						ticketId: id,
						organizacionId,
						mensajeId: mensaje.id,
						autorId: usuarioId,
						autorTipo: actor.tipo,
						interno: false,
						estadoAnterior: ticket.estado,
					}),
				);
			}
			return mensaje;
		});
		return aMensajeDto(mensaje, actor);
	}

	private async alResponder(actor: Actor, ticket: Ticket, ahora: Date) {
		const estado =
			actor.tipo === "cliente" ? "en_progreso" : "esperando_cliente";
		const primera = actor.tipo === "equipo" && !ticket.primeraRespuestaEn;
		await this.repo.actualizar(ticket.id, {
			estado,
			...fechasAl(estado, ahora),
			...(primera && { primeraRespuestaEn: ahora }),
		});
		await this.repo.registrarEventos(
			ticket.id,
			actor.usuarioId,
			cambioDeEstado(ticket.estado, estado),
		);
	}
}

export class CerrarTicketUseCase {
	constructor(
		private readonly acceso: AccesoTickets,
		private readonly repo: TicketRepository,
		private readonly uow: UnitOfWork,
		private readonly eventBus?: EventBus,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		id: number,
	): Promise<TicketDto> {
		const actor = await this.acceso.participante(usuarioId, organizacionId);
		await this.uow.ejecutar(async () => {
			const ticket = await this.acceso.ticket(actor, id);
			if (ticket.estado === "cerrado") return;
			await this.repo.actualizar(id, {
				estado: "cerrado",
				...fechasAl("cerrado", new Date()),
			});
			await this.repo.registrarEventos(
				id,
				usuarioId,
				cambioDeEstado(ticket.estado, "cerrado"),
			);
			await this.eventBus?.publish(
				new TicketEstadoCambiadoEvent({
					ticketId: id,
					organizacionId,
					anterior: ticket.estado,
					nuevo: "cerrado",
				}),
			);
		});
		return aTicketDto(await this.acceso.ticket(actor, id), actor);
	}
}

/** De `resuelto` o `cerrado` vuelve a `en_progreso`; el cliente, solo dentro del plazo. */
export class ReabrirTicketUseCase {
	constructor(
		private readonly acceso: AccesoTickets,
		private readonly repo: TicketRepository,
		private readonly uow: UnitOfWork,
		private readonly eventBus?: EventBus,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		id: number,
	): Promise<TicketDto> {
		const actor = await this.acceso.participante(usuarioId, organizacionId);
		await this.uow.ejecutar(async () => {
			const ticket = await this.acceso.ticket(actor, id);
			const ahora = new Date();
			if (!terminado(ticket.estado)) {
				throw new TicketConflictoError("El ticket ya está abierto");
			}
			if (actor.tipo === "cliente" && !enPlazoDeReapertura(ticket, ahora)) {
				throw new TicketConflictoError();
			}
			await this.repo.actualizar(id, {
				estado: "en_progreso",
				...fechasAl("en_progreso", ahora),
			});
			await this.repo.registrarEventos(
				id,
				usuarioId,
				cambioDeEstado(ticket.estado, "en_progreso"),
			);
			await this.eventBus?.publish(
				new TicketEstadoCambiadoEvent({
					ticketId: id,
					organizacionId,
					anterior: ticket.estado,
					nuevo: "en_progreso",
				}),
			);
		});
		return aTicketDto(await this.acceso.ticket(actor, id), actor);
	}
}

/** Tarea programada: cierra los resueltos sin respuesta. Idempotente entre réplicas. */
export class CerrarTicketsResueltosUseCase {
	constructor(
		private readonly repo: TicketRepository,
		private readonly uow: UnitOfWork,
		private readonly eventBus?: EventBus,
	) {}

	async ejecutar(ahora = new Date()): Promise<void> {
		const limite = haceDias(DIAS_AUTOCIERRE, ahora);
		for (const id of await this.repo.resueltosAntesDe(limite)) {
			await this.uow.ejecutar(async () => {
				if (!(await this.repo.cerrarSiResuelto(id, limite, ahora))) return;
				await this.repo.registrarEventos(
					id,
					null,
					cambioDeEstado("resuelto", "cerrado"),
				);
				await this.eventBus?.publish(
					new TicketEstadoCambiadoEvent({
						ticketId: id,
						anterior: "resuelto",
						nuevo: "cerrado",
					}),
				);
			});
		}
	}
}
