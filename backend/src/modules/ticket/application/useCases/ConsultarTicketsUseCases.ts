import type { Paginacion } from "@/core/shared/domain/Paginacion";
import type { TareasTicket } from "@/modules/tarea";
import type {
	AccesoCliente,
	FiltrosTicket,
	TicketRepository,
} from "../../domain/repository/TicketRepository";
import type { DetalleTicketDto, TicketDto } from "../dtos/TicketDto";
import { aMensajeDto, aTicketDto } from "../mappers";
import { type AccesoTickets, soloDe } from "../services/AccesoTickets";

export class ObtenerTicketsUseCase {
	constructor(
		private readonly acceso: AccesoTickets,
		private readonly repo: TicketRepository,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		{
			pagina,
			limite,
			...filtros
		}: FiltrosTicket & { pagina: number; limite: number },
	): Promise<Paginacion<TicketDto>> {
		const actor = await this.acceso.actor(usuarioId, organizacionId);
		if (actor.tipo === "cliente") {
			// Con estos averiguaría quién atiende cada uno.
			delete filtros.asignadoAId;
			delete filtros.sinAsignar;
			delete filtros.clienteId;
		}
		const { datos, total } = await this.repo.listar(
			organizacionId,
			filtros,
			pagina,
			limite,
			soloDe(actor),
		);
		return {
			datos: datos.map((t) => aTicketDto(t, actor)),
			pagina,
			totalElementos: total,
			totalPaginas: Math.ceil(total / limite),
		};
	}
}

export class ObtenerTicketUseCase {
	constructor(
		private readonly acceso: AccesoTickets,
		private readonly repo: TicketRepository,
		private readonly tareas: TareasTicket,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		id: number,
	): Promise<DetalleTicketDto> {
		const actor = await this.acceso.actor(usuarioId, organizacionId);
		const ticket = await this.acceso.ticket(actor, id);
		const esCliente = actor.tipo === "cliente";
		const mensajes = await this.repo.mensajes(id, esCliente);
		const dto = {
			...aTicketDto(ticket, actor),
			mensajes: mensajes.map((m) => aMensajeDto(m, actor)),
		};
		if (esCliente) return dto;

		const [eventos, tareaIds] = await Promise.all([
			this.repo.eventos(id),
			this.repo.tareaIds(id),
		]);
		const tareas = await Promise.all(
			tareaIds.map((t) => this.tareas.ver(usuarioId, t)),
		);
		return {
			...dto,
			eventos: eventos.map((e) => ({
				...e,
				createdAt: e.createdAt.toISOString(),
			})),
			tareas: tareas.flatMap((t) =>
				t ? [{ id: t.id, titulo: t.titulo, estado: t.estado }] : [],
			),
		};
	}
}

/** Dónde puede abrir tickets como cliente. A un interno sin accesos, lista vacía. */
export class ObtenerAccesosClienteUseCase {
	constructor(private readonly repo: TicketRepository) {}

	ejecutar(usuarioId: number): Promise<AccesoCliente[]> {
		return this.repo.accesosDeCliente(usuarioId);
	}
}
