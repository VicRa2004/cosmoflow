import type { AccesoOrganizacion } from "@/modules/organizacion";
import { SinPermisoTicketError } from "../../domain/error/SinPermisoTicketError";
import { TicketNoEncontradoError } from "../../domain/error/TicketNoEncontradoError";
import type {
	SoloDeCliente,
	Ticket,
	TicketRepository,
} from "../../domain/repository/TicketRepository";

/** Quien pide, dentro de una organización: del equipo (interno) o cliente (ADR 0009). */
export type Actor = { usuarioId: number; organizacionId: number } & (
	| { tipo: "equipo"; gestiona: boolean }
	| { tipo: "cliente"; proyectoIds: number[] }
);

export const soloDe = (actor: Actor): SoloDeCliente | undefined =>
	actor.tipo === "cliente"
		? { creadoPorId: actor.usuarioId, proyectoIds: actor.proyectoIds }
		: undefined;

/** Única barrera de permisos de los tickets. */
export class AccesoTickets {
	constructor(
		private readonly acceso: AccesoOrganizacion,
		private readonly repo: TicketRepository,
	) {}

	/** 404 si no es miembro ni cliente; 403 si es interno sin permisos de tickets. */
	async actor(usuarioId: number, organizacionId: number): Promise<Actor> {
		const quien = { usuarioId, organizacionId };
		const permisos = await this.acceso.permisosDe(usuarioId, organizacionId);
		if (permisos) {
			const gestiona = permisos.includes("tickets:gestionar");
			if (!gestiona && !permisos.includes("tickets:ver")) {
				throw new SinPermisoTicketError();
			}
			return { ...quien, tipo: "equipo", gestiona };
		}
		const proyectoIds = await this.repo.proyectosDeCliente(
			usuarioId,
			organizacionId,
		);
		if (!proyectoIds) {
			throw new TicketNoEncontradoError("Organización no encontrada");
		}
		return { ...quien, tipo: "cliente", proyectoIds };
	}

	/** Del equipo con `tickets:gestionar`. */
	async gestor(usuarioId: number, organizacionId: number): Promise<Actor> {
		const actor = await this.actor(usuarioId, organizacionId);
		if (actor.tipo !== "equipo" || !actor.gestiona) {
			throw new SinPermisoTicketError();
		}
		return actor;
	}

	/** Del equipo con `tickets:configurar`; para un cliente la organización no existe. */
	async configurador(usuarioId: number, organizacionId: number): Promise<void> {
		const permisos = await this.acceso.permisosDe(usuarioId, organizacionId);
		if (!permisos) {
			throw new TicketNoEncontradoError("Organización no encontrada");
		}
		if (!permisos.includes("tickets:configurar")) {
			throw new SinPermisoTicketError();
		}
	}

	/** Para escribir: el cliente en lo suyo, o quien gestiona. */
	async participante(
		usuarioId: number,
		organizacionId: number,
	): Promise<Actor> {
		const actor = await this.actor(usuarioId, organizacionId);
		if (actor.tipo === "equipo" && !actor.gestiona) {
			throw new SinPermisoTicketError();
		}
		return actor;
	}

	async ticket(actor: Actor, id: number): Promise<Ticket> {
		const ticket = await this.repo.buscar(
			actor.organizacionId,
			id,
			soloDe(actor),
		);
		if (!ticket) throw new TicketNoEncontradoError();
		return ticket;
	}
}
