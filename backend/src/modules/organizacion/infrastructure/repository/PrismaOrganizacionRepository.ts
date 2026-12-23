import { prisma } from "@/core/config/prisma";
import type { Paginacion } from "@/core/shared/domain/Paginacion";
import type { Miembro } from "../../domain/Miembro";

/** Roles vivos del miembro: de ahí salen sus permisos y el listado de miembros. */
const rolesVivos = {
	roles: {
		where: { rol: { deletedAt: null } },
		select: { rol: { select: { id: true, nombre: true, permisos: true } } },
	},
} as const;

const unirPermisos = (roles: { rol: { permisos: string[] } }[]) => [
	...new Set(roles.flatMap(({ rol }) => rol.permisos)),
];
import { Organizacion } from "../../domain/Organizacion";
import type {
	OrganizacionDelMiembro,
	OrganizacionFiltros,
	OrganizacionRepository,
} from "../../domain/repository/OrganizacionRepository";
import type { Cliente } from "../../domain/Cliente";
import type { TipoMiembro } from "../../domain/Miembro";

interface PrismaOrganizacionRecord {
	id: number;
	nombre: string;
	descripcion: string;
	color: string;
	avatar: string | null;
}

export class PrismaOrganizacionRepository implements OrganizacionRepository {
	private toDomain({ id, ...datos }: PrismaOrganizacionRecord): Organizacion {
		return Organizacion.reconstituir(id, datos);
	}

	async buscar(
		usuarioId: number,
		{ pagina, limite, nombre, orden }: OrganizacionFiltros,
	): Promise<Paginacion<OrganizacionDelMiembro>> {
		const where = {
			usuarioId,
			tipo: "interno" as const,
			organizacion: {
				deletedAt: null,
				...(nombre && {
					nombre: { contains: nombre, mode: "insensitive" as const },
				}),
			},
		};

		const [registros, totalElementos] = await prisma.$transaction([
			prisma.miembroOrganizacion.findMany({
				where,
				include: { organizacion: true, ...rolesVivos },
				skip: (pagina - 1) * limite,
				take: limite,
				orderBy:
					orden === "recientes"
						? [{ createdAt: "desc" }, { organizacionId: "desc" }]
						: { organizacion: { nombre: "asc" } },
			}),
			prisma.miembroOrganizacion.count({ where }),
		]);

		return {
			datos: registros.map((registro) => ({
				organizacion: this.toDomain(registro.organizacion),
				isAdmin: registro.isAdmin,
				permisos: unirPermisos(registro.roles),
			})),
			pagina,
			totalElementos,
			totalPaginas: Math.ceil(totalElementos / limite),
		};
	}

	async buscarPorId(
		usuarioId: number,
		id: number,
	): Promise<OrganizacionDelMiembro | null> {
		const registro = await prisma.miembroOrganizacion.findFirst({
			where: {
				usuarioId,
				organizacionId: id,
				tipo: "interno",
				organizacion: { deletedAt: null },
			},
			include: { organizacion: true, ...rolesVivos },
		});
		return registro
			? {
					organizacion: this.toDomain(registro.organizacion),
					isAdmin: registro.isAdmin,
					permisos: unirPermisos(registro.roles),
				}
			: null;
	}

	async crear(data: Organizacion, adminId: number): Promise<Organizacion> {
		const registro = await prisma.organizacion.create({
			data: {
				nombre: data.getNombre(),
				descripcion: data.getDescripcion(),
				color: data.getColor(),
				miembros: { create: { usuarioId: adminId, isAdmin: true } },
			},
		});
		return this.toDomain(registro);
	}

	async actualizar(data: Organizacion): Promise<Organizacion> {
		const registro = await prisma.organizacion.update({
			where: { id: data.getId() },
			data: {
				nombre: data.getNombre(),
				descripcion: data.getDescripcion(),
				color: data.getColor(),
				avatar: data.getAvatar(),
			},
		});
		return this.toDomain(registro);
	}

	async esMiembroPorEmail(
		organizacionId: number,
		email: string,
	): Promise<boolean> {
		// A propósito sin `tipo`: un cliente tampoco puede volver a invitarse (409).
		const miembro = await prisma.miembroOrganizacion.findFirst({
			where: {
				organizacionId,
				usuario: {
					email: { equals: email, mode: "insensitive" },
					deletedAt: null,
				},
			},
		});
		return miembro !== null;
	}

	async agregarMiembro(
		organizacionId: number,
		usuarioId: number,
		tipo: TipoMiembro,
		proyectoIds: number[],
	): Promise<TipoMiembro> {
		const miembro = await prisma.miembroOrganizacion.upsert({
			where: { organizacionId_usuarioId: { organizacionId, usuarioId } },
			update: {},
			create: { organizacionId, usuarioId, tipo },
		});
		if (miembro.tipo === "cliente" && tipo === "cliente") {
			// Los proyectos borrados desde que se invitó se ignoran.
			const proyectos = await prisma.proyecto.findMany({
				where: { id: { in: proyectoIds }, organizacionId, deletedAt: null },
				select: { id: true },
			});
			await prisma.accesoClienteProyecto.createMany({
				data: proyectos.map(({ id }) => ({
					organizacionId,
					usuarioId,
					proyectoId: id,
				})),
				skipDuplicates: true,
			});
		}
		return miembro.tipo;
	}

	async buscarMiembros(organizacionId: number): Promise<Miembro[]> {
		const registros = await prisma.miembroOrganizacion.findMany({
			where: { organizacionId, tipo: "interno", usuario: { deletedAt: null } },
			include: {
				usuario: { select: { nombre: true, email: true, avatar: true } },
				...rolesVivos,
			},
			orderBy: [{ isAdmin: "desc" }, { usuario: { nombre: "asc" } }],
		});
		return registros.map(
			({ usuarioId, isAdmin, createdAt, usuario, roles }) => ({
				usuarioId,
				isAdmin,
				createdAt,
				...usuario,
				roles: roles.map(({ rol }) => ({ id: rol.id, nombre: rol.nombre })),
			}),
		);
	}

	async sonProyectos(
		organizacionId: number,
		proyectoIds: number[],
	): Promise<boolean> {
		const total = await prisma.proyecto.count({
			where: { id: { in: proyectoIds }, organizacionId, deletedAt: null },
		});
		return total === proyectoIds.length;
	}

	async buscarClientes(organizacionId: number): Promise<Cliente[]> {
		const registros = await prisma.miembroOrganizacion.findMany({
			where: { organizacionId, tipo: "cliente", usuario: { deletedAt: null } },
			include: {
				usuario: { select: { nombre: true, email: true } },
				accesosCliente: {
					where: { proyecto: { deletedAt: null } },
					select: { proyecto: { select: { id: true, nombre: true } } },
					orderBy: { proyecto: { nombre: "asc" } },
				},
			},
			orderBy: { usuario: { nombre: "asc" } },
		});
		return registros.map(
			({ usuarioId, createdAt, usuario, accesosCliente }) => ({
				usuarioId,
				createdAt,
				...usuario,
				proyectos: accesosCliente.map((a) => a.proyecto),
			}),
		);
	}

	async cambiarProyectosCliente(
		organizacionId: number,
		usuarioId: number,
		proyectoIds: number[],
	): Promise<boolean> {
		const cliente = await prisma.miembroOrganizacion.findFirst({
			where: { organizacionId, usuarioId, tipo: "cliente" },
		});
		if (!cliente) return false;
		await prisma.$transaction([
			prisma.accesoClienteProyecto.deleteMany({
				where: { organizacionId, usuarioId },
			}),
			prisma.accesoClienteProyecto.createMany({
				data: proyectoIds.map((proyectoId) => ({
					organizacionId,
					usuarioId,
					proyectoId,
				})),
			}),
		]);
		return true;
	}

	async revocarCliente(
		organizacionId: number,
		usuarioId: number,
	): Promise<boolean> {
		// Los accesos caen en cascada.
		const { count } = await prisma.miembroOrganizacion.deleteMany({
			where: { organizacionId, usuarioId, tipo: "cliente" },
		});
		return count > 0;
	}

	async quitarMiembro(
		organizacionId: number,
		usuarioId: number,
	): Promise<void> {
		// El asignado de un ticket es siempre un miembro interno.
		await prisma.ticket.updateMany({
			where: { organizacionId, asignadoAId: usuarioId },
			data: { asignadoAId: null },
		});
		await prisma.miembroOrganizacion.delete({
			where: { organizacionId_usuarioId: { organizacionId, usuarioId } },
		});
	}

	async delegarAdministracion(
		organizacionId: number,
		deUsuarioId: number,
		aUsuarioId: number,
	): Promise<void> {
		// Las dos filas a la vez: nunca hay dos admins ni ninguno.
		await prisma.$transaction([
			prisma.miembroOrganizacion.update({
				where: {
					organizacionId_usuarioId: { organizacionId, usuarioId: deUsuarioId },
				},
				data: { isAdmin: false },
			}),
			prisma.miembroOrganizacion.update({
				where: {
					organizacionId_usuarioId: { organizacionId, usuarioId: aUsuarioId },
				},
				data: { isAdmin: true },
			}),
		]);
	}

	async eliminar(id: number): Promise<void> {
		await prisma.organizacion.update({
			where: { id },
			data: { deletedAt: new Date() },
		});
	}
}
