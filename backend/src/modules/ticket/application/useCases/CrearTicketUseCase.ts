import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import { SinPermisoTicketError } from "../../domain/error/SinPermisoTicketError";
import { TicketInvalidoError } from "../../domain/error/TicketInvalidoError";
import { TicketNoEncontradoError } from "../../domain/error/TicketNoEncontradoError";
import { TicketCreadoEvent } from "../../domain/event/TicketEventos";
import type { TicketRepository } from "../../domain/repository/TicketRepository";
import type { CrearTicketDto, TicketDto } from "../dtos/TicketDto";
import { aTicketDto } from "../mappers";
import type { AccesoTickets, Actor } from "../services/AccesoTickets";

/** El cliente abre los suyos; el equipo (`tickets:gestionar`), en nombre de un cliente. */
export class CrearTicketUseCase {
	constructor(
		private readonly acceso: AccesoTickets,
		private readonly repo: TicketRepository,
		private readonly uow: UnitOfWork,
		private readonly eventBus?: EventBus,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		dto: CrearTicketDto,
	): Promise<TicketDto> {
		const actor = await this.acceso.participante(usuarioId, organizacionId);
		const { clienteId, categoriaId, ...campos } = dto;
		const creadoPorId = await this.autor(actor, clienteId, campos.proyectoId);
		if (categoriaId !== undefined) {
			if (actor.tipo === "cliente") throw new SinPermisoTicketError();
			if (!(await this.repo.existeCategoria(organizacionId, categoriaId))) {
				throw new TicketInvalidoError("La categoría no existe");
			}
		}
		const id = await this.uow.ejecutar(async () => {
			const numero = await this.repo.reservarNumero(organizacionId);
			const id = await this.repo.crear({
				...campos,
				organizacionId,
				categoriaId,
				creadoPorId,
				numero,
			});
			// Deja constancia de quién lo dio de alta si no fue el propio cliente.
			await this.repo.registrarEventos(id, usuarioId, [{ tipo: "creado" }]);
			await this.eventBus?.publish(
				new TicketCreadoEvent({
					ticketId: id,
					organizacionId,
					numero,
					proyectoId: campos.proyectoId ?? null,
					creadoPorId,
					actorTipo: actor.tipo,
				}),
			);
			return id;
		});
		return aTicketDto(await this.acceso.ticket(actor, id), actor);
	}

	/** El cliente a cuyo nombre queda, con acceso al proyecto pedido. */
	private async autor(
		actor: Actor,
		clienteId: number | undefined,
		proyectoId: number | undefined,
	): Promise<number> {
		let autor = actor.usuarioId;
		let proyectoIds: number[] | null;
		if (actor.tipo === "cliente") {
			if (clienteId !== undefined && clienteId !== autor) {
				throw new SinPermisoTicketError();
			}
			proyectoIds = actor.proyectoIds;
		} else {
			if (clienteId === undefined) {
				throw new TicketInvalidoError("Indica en nombre de qué cliente");
			}
			autor = clienteId;
			proyectoIds = await this.repo.proyectosDeCliente(
				clienteId,
				actor.organizacionId,
			);
			if (!proyectoIds) {
				throw new TicketNoEncontradoError("Cliente no encontrado");
			}
		}
		if (proyectoId !== undefined && !proyectoIds.includes(proyectoId)) {
			throw new TicketNoEncontradoError("Proyecto no encontrado");
		}
		return autor;
	}
}
