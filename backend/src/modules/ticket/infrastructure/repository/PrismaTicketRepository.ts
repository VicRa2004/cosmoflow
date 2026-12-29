import { prisma } from "@/core/config/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type {
	AccesoCliente,
	CambiosTicket,
	EventoTicket,
	FiltrosTicket,
	Mensaje,
	NuevoTicket,
	Referencia,
	SoloDeCliente,
	Ticket,
	TicketRepository,
} from "../../domain/repository/TicketRepository";

const referencia = { select: { id: true, nombre: true } } as const;
const include = {
	proyecto: referencia,
	categoria: referencia,
	creadoPor: referencia,
	asignadoA: referencia,
} as const;
const conAutor = {
	id: true,
	contenido: true,
	interno: true,
	createdAt: true,
	autor: referencia,
} as const;

const visibles = ({
	creadoPorId,
	proyectoIds,
}: SoloDeCliente): Prisma.TicketWhereInput => ({
	creadoPorId,
	OR: [{ proyectoId: null }, { proyectoId: { in: proyectoIds } }],
});

export class PrismaTicketRepository implements TicketRepository {
	async reservarNumero(organizacionId: number): Promise<number> {
		// El UPDATE bloquea la fila hasta el commit: las altas simultáneas hacen cola.
		const [fila] = await prisma.$queryRaw<{ numero: number }[]>`
			UPDATE organizacion SET org_ultimo_ticket = org_ultimo_ticket + 1
			WHERE org_id = ${organizacionId}
			RETURNING org_ultimo_ticket AS numero`;
		return (fila as { numero: number }).numero;
	}

	async crear(datos: NuevoTicket): Promise<number> {
		const { id } = await prisma.ticket.create({ data: datos });
		return id;
	}

	buscar(
		organizacionId: number,
		id: number,
		soloDe?: SoloDeCliente,
	): Promise<Ticket | null> {
		return prisma.ticket.findFirst({
			where: { id, organizacionId, ...(soloDe && visibles(soloDe)) },
			include,
		});
	}

	async listar(
		organizacionId: number,
		filtros: FiltrosTicket,
		pagina: number,
		limite: number,
		soloDe?: SoloDeCliente,
	) {
		const { busqueda, sinAsignar, clienteId, asignadoAId, ...campos } = filtros;
		const contiene = { contains: busqueda, mode: "insensitive" as const };
		const where: Prisma.TicketWhereInput = {
			organizacionId,
			...campos,
			AND: [
				soloDe ? visibles(soloDe) : {},
				clienteId ? { creadoPorId: clienteId } : {},
				asignadoAId ? { asignadoAId } : {},
				sinAsignar ? { asignadoAId: null } : {},
				busqueda
					? { OR: [{ titulo: contiene }, { descripcion: contiene }] }
					: {},
			],
		};
		const [datos, total] = await Promise.all([
			prisma.ticket.findMany({
				where,
				include,
				orderBy: { id: "desc" },
				skip: (pagina - 1) * limite,
				take: limite,
			}),
			prisma.ticket.count({ where }),
		]);
		return { datos, total };
	}

	async actualizar(id: number, cambios: CambiosTicket): Promise<void> {
		await prisma.ticket.update({ where: { id }, data: cambios });
	}

	mensajes(ticketId: number, soloPublicos: boolean): Promise<Mensaje[]> {
		return prisma.ticketMensaje.findMany({
			where: { ticketId, ...(soloPublicos && { interno: false }) },
			select: conAutor,
			orderBy: { id: "asc" },
		});
	}

	buscarMensaje(ticketId: number, id: number): Promise<Mensaje | null> {
		return prisma.ticketMensaje.findFirst({
			where: { id, ticketId },
			select: conAutor,
		});
	}

	crearMensaje(datos: {
		ticketId: number;
		autorId: number;
		contenido: string;
		interno: boolean;
	}): Promise<Mensaje> {
		return prisma.ticketMensaje.create({ data: datos, select: conAutor });
	}

	async registrarEventos(
		ticketId: number,
		actorId: number | null,
		eventos: EventoTicket[],
	): Promise<void> {
		if (eventos.length === 0) return;
		await prisma.ticketEvento.createMany({
			data: eventos.map((e) => ({ ticketId, actorId, ...e })),
		});
	}

	eventos(ticketId: number) {
		return prisma.ticketEvento.findMany({
			where: { ticketId },
			select: {
				id: true,
				tipo: true,
				datos: true,
				createdAt: true,
				actor: referencia,
			},
			orderBy: { id: "asc" },
		});
	}

	async proyectosDeCliente(
		usuarioId: number,
		organizacionId: number,
	): Promise<number[] | null> {
		const cliente = await prisma.miembroOrganizacion.findFirst({
			where: {
				organizacionId,
				usuarioId,
				tipo: "cliente",
				organizacion: { deletedAt: null },
				usuario: { deletedAt: null },
			},
			select: {
				accesosCliente: {
					where: { proyecto: { deletedAt: null } },
					select: { proyectoId: true },
				},
			},
		});
		return cliente ? cliente.accesosCliente.map((a) => a.proyectoId) : null;
	}

	async accesosDeCliente(usuarioId: number): Promise<AccesoCliente[]> {
		const filas = await prisma.miembroOrganizacion.findMany({
			where: {
				usuarioId,
				tipo: "cliente",
				organizacion: { deletedAt: null },
				usuario: { deletedAt: null },
			},
			select: {
				organizacion: {
					select: {
						id: true,
						nombre: true,
						categoriasTicket: {
							where: { deletedAt: null },
							select: referencia.select,
							orderBy: { nombre: "asc" },
						},
					},
				},
				accesosCliente: {
					where: { proyecto: { deletedAt: null } },
					select: { proyecto: referencia },
					orderBy: { proyecto: { nombre: "asc" } },
				},
			},
			orderBy: { organizacion: { nombre: "asc" } },
		});
		return filas.map(({ organizacion, accesosCliente }) => ({
			id: organizacion.id,
			nombre: organizacion.nombre,
			proyectos: accesosCliente.map((a) => a.proyecto),
			categorias: organizacion.categoriasTicket,
		}));
	}

	async proyectoBorrado(id: number): Promise<boolean> {
		const total = await prisma.proyecto.count({
			where: { id, deletedAt: { not: null } },
		});
		return total > 0;
	}

	categorias(organizacionId: number): Promise<Referencia[]> {
		return prisma.ticketCategoria.findMany({
			where: { organizacionId, deletedAt: null },
			select: referencia.select,
			orderBy: { nombre: "asc" },
		});
	}

	async bloquearCategorias(organizacionId: number): Promise<void> {
		await prisma.$queryRaw`
			SELECT 1 FROM organizacion WHERE org_id = ${organizacionId} FOR NO KEY UPDATE`;
	}

	crearCategoria(organizacionId: number, nombre: string): Promise<Referencia> {
		return prisma.ticketCategoria.create({
			data: { organizacionId, nombre },
			select: referencia.select,
		});
	}

	async renombrarCategoria(id: number, nombre: string): Promise<void> {
		await prisma.ticketCategoria.update({ where: { id }, data: { nombre } });
	}

	async borrarCategoria(id: number): Promise<void> {
		await prisma.ticketCategoria.update({
			where: { id },
			data: { deletedAt: new Date() },
		});
	}

	async esInterno(usuarioId: number, organizacionId: number): Promise<boolean> {
		const total = await prisma.miembroOrganizacion.count({
			where: {
				organizacionId,
				usuarioId,
				tipo: "interno",
				usuario: { deletedAt: null },
			},
		});
		return total > 0;
	}

	async existeCategoria(organizacionId: number, id: number): Promise<boolean> {
		const total = await prisma.ticketCategoria.count({
			where: { id, organizacionId, deletedAt: null },
		});
		return total > 0;
	}

	async tareaIds(ticketId: number): Promise<number[]> {
		const filas = await prisma.ticketTarea.findMany({
			where: { ticketId },
			select: { tareaId: true },
			orderBy: { tareaId: "asc" },
		});
		return filas.map((f) => f.tareaId);
	}

	async vincular(
		organizacionId: number,
		ticketId: number,
		tareaId: number,
	): Promise<boolean> {
		const { count } = await prisma.ticketTarea.createMany({
			data: { organizacionId, ticketId, tareaId },
			skipDuplicates: true,
		});
		return count > 0;
	}

	async desvincular(ticketId: number, tareaId: number): Promise<boolean> {
		const { count } = await prisma.ticketTarea.deleteMany({
			where: { ticketId, tareaId },
		});
		return count > 0;
	}

	async resueltosAntesDe(antesDe: Date): Promise<number[]> {
		const filas = await prisma.ticket.findMany({
			where: { estado: "resuelto", resueltoEn: { lt: antesDe } },
			select: { id: true },
		});
		return filas.map((f) => f.id);
	}

	async cerrarSiResuelto(
		id: number,
		antesDe: Date,
		ahora: Date,
	): Promise<boolean> {
		const { count } = await prisma.ticket.updateMany({
			where: { id, estado: "resuelto", resueltoEn: { lt: antesDe } },
			data: { estado: "cerrado", cerradoEn: ahora },
		});
		return count > 0;
	}
}
