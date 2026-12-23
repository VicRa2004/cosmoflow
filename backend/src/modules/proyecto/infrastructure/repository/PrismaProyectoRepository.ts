import { prisma } from "@/core/config/prisma";
import { type EstadoProyecto, Proyecto } from "../../domain/Proyecto";
import type {
	ProgresoProyecto,
	ProyectoRepository,
} from "../../domain/repository/ProyectoRepository";

/** `@db.Date` llega como medianoche UTC: el día ISO es su parte de fecha. */
const aDia = (fecha: Date | null) => fecha?.toISOString().slice(0, 10) ?? null;
const aFecha = (dia: string | null) => (dia ? new Date(dia) : null);

// Un equipo borrado deja de contar sin tocar `proyecto_equipo`.
const include = {
	equipos: {
		where: { equipo: { deletedAt: null } },
		orderBy: { equipoId: "asc" },
	},
	integrantes: { orderBy: { usuarioId: "asc" } },
} as const;

interface PrismaProyectoRecord {
	id: number;
	organizacionId: number;
	nombre: string;
	descripcion: string;
	estado: EstadoProyecto;
	color: string | null;
	fechaInicio: Date | null;
	fechaFin: Date | null;
	equipos: { equipoId: number }[];
	integrantes: { usuarioId: number }[];
}

export class PrismaProyectoRepository implements ProyectoRepository {
	private toDomain(raw: PrismaProyectoRecord): Proyecto {
		return Proyecto.reconstituir(raw.id, raw.organizacionId, {
			nombre: raw.nombre,
			descripcion: raw.descripcion,
			estado: raw.estado,
			color: raw.color,
			fechaInicio: aDia(raw.fechaInicio),
			fechaFin: aDia(raw.fechaFin),
			equipoIds: raw.equipos.map((e) => e.equipoId),
			integranteIds: raw.integrantes.map((i) => i.usuarioId),
		});
	}

	private datos(proyecto: Proyecto) {
		return {
			nombre: proyecto.getNombre(),
			descripcion: proyecto.getDescripcion(),
			estado: proyecto.getEstado(),
			color: proyecto.getColor(),
			fechaInicio: aFecha(proyecto.getFechaInicio()),
			fechaFin: aFecha(proyecto.getFechaFin()),
			equipos: {
				createMany: {
					data: proyecto.getEquipoIds().map((equipoId) => ({ equipoId })),
				},
			},
			integrantes: {
				createMany: {
					data: proyecto.getIntegranteIds().map((usuarioId) => ({ usuarioId })),
				},
			},
		};
	}

	async buscar(
		organizacionId: number,
		{ estado, miembroId }: { estado?: EstadoProyecto; miembroId?: number },
	) {
		// shortcut: sin paginar; paginar si una organización llega a cientos de proyectos.
		const registros = await prisma.proyecto.findMany({
			where: {
				organizacionId,
				deletedAt: null,
				estado,
				...(miembroId && {
					OR: [
						{ integrantes: { some: { usuarioId: miembroId } } },
						{
							equipos: {
								some: {
									equipo: {
										deletedAt: null,
										miembros: { some: { usuarioId: miembroId } },
									},
								},
							},
						},
					],
				}),
			},
			include,
			orderBy: { nombre: "asc" },
		});
		return registros.map((r) => this.toDomain(r));
	}

	async buscarPorId(organizacionId: number, id: number) {
		const registro = await prisma.proyecto.findFirst({
			where: { id, organizacionId, deletedAt: null },
			include,
		});
		return registro ? this.toDomain(registro) : null;
	}

	async buscarSoloPorId(id: number) {
		const registro = await prisma.proyecto.findFirst({
			where: { id, deletedAt: null },
			include,
		});
		return registro ? this.toDomain(registro) : null;
	}

	async miembrosDe(proyecto: Proyecto): Promise<number[]> {
		const deEquipos = await prisma.miembroEquipo.findMany({
			where: { equipoId: { in: [...proyecto.getEquipoIds()] } },
			select: { usuarioId: true },
		});
		return [
			...new Set([
				...deEquipos.map((m) => m.usuarioId),
				...proyecto.getIntegranteIds(),
			]),
		];
	}

	async progreso(proyectoIds: number[]) {
		const grupos = await prisma.tarea.groupBy({
			by: ["proyectoId", "estado"],
			where: {
				proyectoId: { in: proyectoIds },
				deletedAt: null,
				estado: { not: "cancelada" },
			},
			_count: true,
		});
		const progreso = new Map<number, ProgresoProyecto>();
		for (const { proyectoId, estado, _count } of grupos) {
			if (proyectoId === null) continue;
			const p = progreso.get(proyectoId) ?? { tareas: 0, completadas: 0 };
			p.tareas += _count;
			if (estado === "completada") p.completadas += _count;
			progreso.set(proyectoId, p);
		}
		return progreso;
	}

	async crear(proyecto: Proyecto): Promise<Proyecto> {
		const registro = await prisma.proyecto.create({
			data: {
				organizacionId: proyecto.getOrganizacionId(),
				...this.datos(proyecto),
			},
			include,
		});
		return this.toDomain(registro);
	}

	async actualizar(proyecto: Proyecto): Promise<Proyecto> {
		const id = proyecto.getId();
		const [, , registro] = await prisma.$transaction([
			prisma.proyectoEquipo.deleteMany({ where: { proyectoId: id } }),
			prisma.integranteProyecto.deleteMany({ where: { proyectoId: id } }),
			prisma.proyecto.update({
				where: { id },
				data: this.datos(proyecto),
				include,
			}),
		]);
		return this.toDomain(registro);
	}

	async eliminar(organizacionId: number, id: number): Promise<void> {
		await prisma.proyecto.update({
			where: { organizacionId_id: { organizacionId, id } },
			data: { deletedAt: new Date() },
		});
	}

	async sonEquipos(organizacionId: number, equipoIds: number[]) {
		const unicos = [...new Set(equipoIds)];
		const encontrados = await prisma.equipo.count({
			where: { id: { in: unicos }, organizacionId, deletedAt: null },
		});
		return encontrados === unicos.length;
	}

	async sonMiembros(organizacionId: number, usuarioIds: number[]) {
		const unicos = [...new Set(usuarioIds)];
		const encontrados = await prisma.miembroOrganizacion.count({
			where: { tipo: "interno", organizacionId, usuarioId: { in: unicos } },
		});
		return encontrados === unicos.length;
	}

	async proyectosSoloCon(organizacionId: number, equipoId: number) {
		const proyectos = await prisma.proyecto.findMany({
			where: {
				organizacionId,
				deletedAt: null,
				equipos: { some: { equipoId } },
			},
			select: {
				nombre: true,
				equipos: {
					where: { equipo: { deletedAt: null } },
					select: { equipoId: true },
				},
				integrantes: { select: { usuarioId: true } },
			},
		});
		return proyectos
			.filter(
				(p) =>
					p.integrantes.length === 0 &&
					p.equipos.every((e) => e.equipoId === equipoId),
			)
			.map((p) => p.nombre);
	}
}
