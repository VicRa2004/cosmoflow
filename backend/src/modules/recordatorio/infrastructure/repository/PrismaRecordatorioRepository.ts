import { prisma } from "@/core/config/prisma";
import type { Paginacion } from "@/core/shared/domain/Paginacion";
import type { Prisma } from "@/generated/prisma/client";
import { Recordatorio } from "../../domain/Recordatorio";
import type {
	RecordatorioFiltros,
	RecordatorioRepository,
} from "../../domain/repository/RecordatorioRepository";

const include = {
	usuario: { select: { id: true, nombre: true } },
	organizacion: { select: { id: true, nombre: true, deletedAt: true } },
	destinatarios: {
		where: { miembro: { usuario: { deletedAt: null } } },
		orderBy: { usuarioId: "asc" as const },
		select: {
			usuarioId: true,
			miembro: {
				select: { usuario: { select: { id: true, nombre: true } } },
			},
		},
	},
} satisfies Prisma.RecordatorioInclude;

type PrismaRecordatorioRecord = Prisma.RecordatorioGetPayload<{
	include: typeof include;
}>;

const aFechaSolo = (dia: string | null): Date | null =>
	dia ? new Date(`${dia}T00:00:00.000Z`) : null;

const deFechaSolo = (fecha: Date): string => fecha.toISOString().slice(0, 10);

export class PrismaRecordatorioRepository implements RecordatorioRepository {
	private toDomain(raw: PrismaRecordatorioRecord): Recordatorio {
		return Recordatorio.reconstituir(
			raw.id,
			raw.usuarioId,
			{
				titulo: raw.titulo,
				descripcion: raw.descripcion,
				organizacionId: raw.organizacionId,
				paraTodos: raw.paraTodos,
				destinatarioIds: raw.destinatarios.map((d) => d.usuarioId),
				zonaHoraria: raw.zonaHoraria,
				fechaInicio: deFechaSolo(raw.fechaInicio),
				horaLocal: raw.horaLocal,
				tipoRepeticion: raw.tipoRepeticion,
				intervalo: raw.intervalo,
				diasSemana: raw.diasSemana,
				fechaFin: raw.fechaFin ? deFechaSolo(raw.fechaFin) : null,
				maxRepeticiones: raw.maxRepeticiones,
			},
			{
				estado: raw.estado,
				proximaOcurrencia: raw.proximaOcurrencia,
				ultimoEnvioEn: raw.ultimoEnvioEn,
				ocurrenciasEnviadas: raw.ocurrenciasEnviadas,
			},
			{
				creadorNombre: raw.usuario.nombre,
				organizacionNombre: raw.organizacion?.nombre ?? null,
				destinatarios: raw.destinatarios.map((d) => ({
					id: d.miembro.usuario.id,
					nombre: d.miembro.usuario.nombre,
				})),
				createdAt: raw.createdAt,
				updatedAt: raw.updatedAt,
				deletedAt: raw.deletedAt,
			},
		);
	}

	async crear(recordatorio: Recordatorio): Promise<Recordatorio> {
		const datos = recordatorio.getDatos();
		const ejecucion = recordatorio.getEjecucion();
		const creado = await prisma.recordatorio.create({
			data: {
				usuarioId: recordatorio.getUsuarioId(),
				organizacionId: datos.organizacionId,
				titulo: datos.titulo,
				descripcion: datos.descripcion,
				estado: ejecucion.estado,
				paraTodos: datos.paraTodos,
				zonaHoraria: datos.zonaHoraria,
				fechaInicio: aFechaSolo(datos.fechaInicio) as Date,
				horaLocal: datos.horaLocal,
				tipoRepeticion: datos.tipoRepeticion,
				intervalo: datos.intervalo,
				diasSemana: datos.diasSemana,
				fechaFin: aFechaSolo(datos.fechaFin),
				maxRepeticiones: datos.maxRepeticiones,
				proximaOcurrencia: ejecucion.proximaOcurrencia,
				ultimoEnvioEn: ejecucion.ultimoEnvioEn,
				ocurrenciasEnviadas: ejecucion.ocurrenciasEnviadas,
				...(datos.organizacionId !== null &&
				!datos.paraTodos &&
				datos.destinatarioIds.length > 0
					? {
							destinatarios: {
								create: datos.destinatarioIds.map((usuarioId) => ({
									usuarioId,
								})),
							},
						}
					: {}),
			},
			include,
		});
		return this.toDomain(creado);
	}

	async actualizar(recordatorio: Recordatorio): Promise<Recordatorio> {
		const datos = recordatorio.getDatos();
		const ejecucion = recordatorio.getEjecucion();
		const actualizado = await prisma.recordatorio.update({
			where: { id: recordatorio.getId() },
			data: {
				titulo: datos.titulo,
				descripcion: datos.descripcion,
				estado: ejecucion.estado,
				paraTodos: datos.paraTodos,
				zonaHoraria: datos.zonaHoraria,
				fechaInicio: aFechaSolo(datos.fechaInicio) as Date,
				horaLocal: datos.horaLocal,
				tipoRepeticion: datos.tipoRepeticion,
				intervalo: datos.intervalo,
				diasSemana: datos.diasSemana,
				fechaFin: aFechaSolo(datos.fechaFin),
				maxRepeticiones: datos.maxRepeticiones,
				proximaOcurrencia: ejecucion.proximaOcurrencia,
				ultimoEnvioEn: ejecucion.ultimoEnvioEn,
				ocurrenciasEnviadas: ejecucion.ocurrenciasEnviadas,
				destinatarios: {
					deleteMany: {},
					...(datos.organizacionId !== null &&
					!datos.paraTodos &&
					datos.destinatarioIds.length > 0
						? {
								create: datos.destinatarioIds.map((usuarioId) => ({
									usuarioId,
								})),
							}
						: {}),
				},
			},
			include,
		});
		return this.toDomain(actualizado);
	}

	async buscarPorId(id: number): Promise<Recordatorio | null> {
		const registro = await prisma.recordatorio.findFirst({
			where: {
				id,
				deletedAt: null,
				OR: [{ organizacionId: null }, { organizacion: { deletedAt: null } }],
			},
			include,
		});
		return registro ? this.toDomain(registro) : null;
	}

	async buscarEliminadoPorId(id: number): Promise<Recordatorio | null> {
		const registro = await prisma.recordatorio.findFirst({
			where: {
				id,
				deletedAt: { not: null },
				OR: [{ organizacionId: null }, { organizacion: { deletedAt: null } }],
			},
			include,
		});
		return registro ? this.toDomain(registro) : null;
	}

	async listarVisibles(
		usuarioId: number,
		{ pagina, limite, ambito, organizacionId, estado }: RecordatorioFiltros,
	): Promise<Paginacion<Recordatorio>> {
		const filtroPersonal: Prisma.RecordatorioWhereInput = {
			organizacionId: null,
			usuarioId,
		};
		const filtroOrg: Prisma.RecordatorioWhereInput = {
			organizacionId: organizacionId ?? { not: null },
			organizacion: {
				deletedAt: null,
				miembros: { some: { usuarioId } },
			},
			OR: [
				{ paraTodos: true },
				{ usuarioId },
				{ destinatarios: { some: { usuarioId } } },
				{ organizacion: { miembros: { some: { usuarioId, isAdmin: true } } } },
			],
		};

		const filtroAmbito: Prisma.RecordatorioWhereInput =
			organizacionId !== undefined || ambito === "organizacion"
				? filtroOrg
				: ambito === "personal"
					? filtroPersonal
					: { OR: [filtroPersonal, filtroOrg] };

		const where: Prisma.RecordatorioWhereInput = {
			deletedAt: null,
			...filtroAmbito,
			...(estado !== undefined && { estado }),
		};

		const [registros, totalElementos] = await prisma.$transaction([
			prisma.recordatorio.findMany({
				where,
				include,
				orderBy: [
					{ proximaOcurrencia: { sort: "asc", nulls: "last" } },
					{ id: "desc" },
				],
				skip: (pagina - 1) * limite,
				take: limite,
			}),
			prisma.recordatorio.count({ where }),
		]);

		return {
			datos: registros.map((r) => this.toDomain(r)),
			pagina,
			totalElementos,
			totalPaginas: Math.ceil(totalElementos / limite),
		};
	}

	async listarPapelera(
		usuarioId: number,
		{ pagina, limite }: { pagina: number; limite: number },
	): Promise<Paginacion<Recordatorio>> {
		const where: Prisma.RecordatorioWhereInput = {
			deletedAt: { not: null },
			OR: [
				{ organizacionId: null, usuarioId },
				{
					organizacionId: { not: null },
					organizacion: { deletedAt: null, miembros: { some: { usuarioId } } },
					OR: [
						{ usuarioId },
						{
							organizacion: {
								miembros: { some: { usuarioId, isAdmin: true } },
							},
						},
					],
				},
			],
		};

		const [registros, totalElementos] = await prisma.$transaction([
			prisma.recordatorio.findMany({
				where,
				include,
				orderBy: [{ deletedAt: "desc" }, { id: "desc" }],
				skip: (pagina - 1) * limite,
				take: limite,
			}),
			prisma.recordatorio.count({ where }),
		]);

		return {
			datos: registros.map((r) => this.toDomain(r)),
			pagina,
			totalElementos,
			totalPaginas: Math.ceil(totalElementos / limite),
		};
	}

	async eliminarLogico(id: number): Promise<void> {
		await prisma.recordatorio.update({
			where: { id },
			data: { deletedAt: new Date() },
		});
	}

	async restaurar(id: number): Promise<void> {
		await prisma.recordatorio.update({
			where: { id },
			data: { deletedAt: null },
		});
	}

	async eliminarDefinitivo(id: number): Promise<void> {
		await prisma.recordatorio.delete({ where: { id } });
	}

	async purgarEliminados(antesDe: Date): Promise<number> {
		const { count } = await prisma.recordatorio.deleteMany({
			where: { deletedAt: { lt: antesDe } },
		});
		return count;
	}

	async listarPendientesParaDespachar(
		ahora: Date,
		limite: number,
	): Promise<Recordatorio[]> {
		const registros = await prisma.recordatorio.findMany({
			where: {
				deletedAt: null,
				estado: "activo",
				proximaOcurrencia: { lte: ahora },
				OR: [{ organizacionId: null }, { organizacion: { deletedAt: null } }],
			},
			include,
			orderBy: [{ proximaOcurrencia: "asc" }, { id: "asc" }],
			take: limite,
		});
		return registros.map((r) => this.toDomain(r));
	}

	async obtenerMiembrosOrganizacion(organizacionId: number): Promise<number[]> {
		const filas = await prisma.miembroOrganizacion.findMany({
			where: {
				organizacionId,
				usuario: { deletedAt: null, isActivo: true },
			},
			select: { usuarioId: true },
			orderBy: { usuarioId: "asc" },
		});
		return filas.map((f) => f.usuarioId);
	}

	async sonMiembrosOrganizacion(
		organizacionId: number,
		usuarioIds: number[],
	): Promise<boolean> {
		if (usuarioIds.length === 0) return true;
		const unicos = [...new Set(usuarioIds)];
		const count = await prisma.miembroOrganizacion.count({
			where: {
				organizacionId,
				usuarioId: { in: unicos },
				usuario: { deletedAt: null },
			},
		});
		return count === unicos.length;
	}
}
