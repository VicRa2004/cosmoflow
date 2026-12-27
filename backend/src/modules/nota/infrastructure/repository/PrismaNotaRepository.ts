import { prisma } from "@/core/config/prisma";
import type { Paginacion } from "@/core/shared/domain/Paginacion";
import { Prisma } from "@/generated/prisma/client";
import { Nota } from "../../domain/Nota";
import type { SobreCifrado } from "../../domain/SobreCifrado";
import type {
	AmbitoNotas,
	NotaFiltros,
	NotaIndice,
	NotaIndiceFiltros,
	NotaRepository,
} from "../../domain/repository/NotaRepository";

// Los tags borrados siguen en `nota_tag`, pero ya no forman parte de la nota.
const include = {
	tags: { where: { tag: { deletedAt: null } }, select: { tagId: true } },
} satisfies Prisma.NotaInclude;

type PrismaNotaRecord = Prisma.NotaGetPayload<{ include: typeof include }>;

// Las personales son las suyas sin proyecto.
const whereAmbito = (ambito: AmbitoNotas) =>
	"usuarioId" in ambito
		? { usuarioId: ambito.usuarioId, proyectoId: null }
		: ambito;

const orden = [
	{ fijada: "desc" },
	{ updatedAt: "desc" },
	{ id: "desc" },
] satisfies Prisma.NotaOrderByWithRelationInput[];

const whereDe = (
	ambito: AmbitoNotas,
	{
		busqueda,
		tagId,
		fijada,
		carpetaId,
		titulo,
		creadaDesde,
		creadaHasta,
		editadaDesde,
		editadaHasta,
	}: Omit<NotaFiltros, "pagina" | "limite">,
): Prisma.NotaWhereInput => ({
	...whereAmbito(ambito),
	deletedAt: null,
	...(carpetaId && { carpetaId }),
	...(fijada !== undefined && { fijada }),
	...(titulo && { titulo: { equals: titulo, mode: "insensitive" } }),
	createdAt: { gte: creadaDesde, lte: creadaHasta },
	updatedAt: { gte: editadaDesde, lte: editadaHasta },
	...(busqueda && {
		OR: [
			{ titulo: { contains: busqueda, mode: "insensitive" } },
			{ contenido: { contains: busqueda, mode: "insensitive" } },
		],
	}),
	...(tagId && { tags: { some: { tagId, tag: { deletedAt: null } } } }),
});

export class PrismaNotaRepository implements NotaRepository {
	private toDomain(raw: PrismaNotaRecord): Nota {
		return Nota.reconstituir(
			raw.id,
			raw.usuarioId,
			{
				titulo: raw.titulo,
				contenido: raw.contenido,
				sobre: raw.sobre as SobreCifrado | null,
				color: raw.color,
				isFijada: raw.fijada,
				tagIds: raw.tags.map((t) => t.tagId),
				carpetaId: raw.carpetaId,
			},
			raw.updatedAt,
			raw.organizacionId && raw.proyectoId
				? { organizacionId: raw.organizacionId, proyectoId: raw.proyectoId }
				: null,
			raw.createdAt,
			raw.version,
		);
	}

	async buscar(
		ambito: AmbitoNotas,
		{ pagina, limite, ...filtros }: NotaFiltros,
	): Promise<Paginacion<Nota>> {
		const where = whereDe(ambito, filtros);

		const [registros, totalElementos] = await prisma.$transaction([
			prisma.nota.findMany({
				where,
				include,
				orderBy: orden,
				skip: (pagina - 1) * limite,
				take: limite,
			}),
			prisma.nota.count({ where }),
		]);

		return {
			datos: registros.map((registro) => this.toDomain(registro)),
			pagina,
			totalElementos,
			totalPaginas: Math.ceil(totalElementos / limite),
		};
	}

	async buscarIndice(
		ambito: AmbitoNotas,
		filtros: NotaIndiceFiltros,
	): Promise<NotaIndice[]> {
		const where = whereDe(ambito, filtros);
		// Aparte, para no traer el sobre (cientos de KB) de cada una.
		const cifradas = await prisma.nota.findMany({
			where: { AND: [where, { sobre: { not: Prisma.DbNull } }] },
			select: { id: true },
		});
		const ids = new Set(cifradas.map((n) => n.id));
		const filas = await prisma.nota.findMany({
			where,
			select: {
				id: true,
				titulo: true,
				color: true,
				carpetaId: true,
				fijada: true,
				createdAt: true,
				updatedAt: true,
			},
			orderBy: orden,
		});
		return filas.map(({ fijada, createdAt, updatedAt, ...resto }) => ({
			...resto,
			isFijada: fijada,
			isCifrada: ids.has(resto.id),
			createdAt: createdAt.toISOString(),
			updatedAt: updatedAt.toISOString(),
		}));
	}

	async buscarPorId(id: number): Promise<Nota | null> {
		const registro = await prisma.nota.findFirst({
			where: { id, deletedAt: null },
			include,
		});
		return registro ? this.toDomain(registro) : null;
	}

	// Consulta la tabla del módulo `tag` sin importar su código: solo el dato.
	async sonTagsDe(
		dueno: { usuarioId: number } | { organizacionId: number },
		tagIds: number[],
	): Promise<boolean> {
		const unicos = [...new Set(tagIds)];
		const propios = await prisma.tag.count({
			where: { id: { in: unicos }, ...dueno, deletedAt: null },
		});
		return propios === unicos.length;
	}

	async esCarpetaDe(ambito: AmbitoNotas, carpetaId: number): Promise<boolean> {
		const carpeta = await prisma.carpetaNota.findFirst({
			where: { id: carpetaId, ...whereAmbito(ambito), deletedAt: null },
			select: { id: true },
		});
		return carpeta !== null;
	}

	async bloquear(id: number): Promise<void> {
		await prisma.$queryRaw`SELECT 1 FROM "nota" WHERE "not_id" = ${id} FOR UPDATE`;
	}

	async crear(data: Nota): Promise<Nota> {
		const { titulo, contenido, sobre, color, isFijada, tagIds, carpetaId } =
			data.getDatos();
		const registro = await prisma.nota.create({
			data: {
				usuarioId: data.getUsuarioId(),
				...data.getProyecto(),
				titulo,
				contenido,
				sobre: sobre ? { ...sobre } : Prisma.DbNull,
				color,
				fijada: isFijada,
				carpetaId,
				tags: { create: tagIds.map((tagId) => ({ tagId })) },
			},
			include,
		});
		return this.toDomain(registro);
	}

	async actualizar(data: Nota): Promise<Nota> {
		const { titulo, contenido, sobre, color, isFijada, tagIds, carpetaId } =
			data.getDatos();
		const registro = await prisma.nota.update({
			where: { id: data.getId() },
			data: {
				titulo,
				contenido,
				sobre: sobre ? { ...sobre } : Prisma.DbNull,
				color,
				fijada: isFijada,
				carpetaId,
				version: { increment: 1 },
				tags: { deleteMany: {}, create: tagIds.map((tagId) => ({ tagId })) },
			},
			include,
		});
		return this.toDomain(registro);
	}

	async buscarPapelera(
		usuarioId: number,
		{ pagina, limite }: { pagina: number; limite: number },
	): Promise<Paginacion<Nota>> {
		const esMiembro = { some: { usuarioId } };
		// Misma visibilidad que `ProyectosNota.ve`, en una sola consulta.
		const where: Prisma.NotaWhereInput = {
			deletedAt: { not: null },
			OR: [
				{ usuarioId, proyectoId: null },
				{
					proyecto: {
						deletedAt: null,
						OR: [
							{ integrantes: esMiembro },
							{ equipos: { some: { equipo: { miembros: esMiembro } } } },
						],
					},
				},
			],
		};
		const [registros, totalElementos] = await prisma.$transaction([
			prisma.nota.findMany({
				where,
				include,
				orderBy: [{ deletedAt: "desc" }, { id: "desc" }],
				skip: (pagina - 1) * limite,
				take: limite,
			}),
			prisma.nota.count({ where }),
		]);
		return {
			datos: registros.map((registro) => this.toDomain(registro)),
			pagina,
			totalElementos,
			totalPaginas: Math.ceil(totalElementos / limite),
		};
	}

	async buscarEliminadaPorId(id: number): Promise<Nota | null> {
		const registro = await prisma.nota.findFirst({
			where: { id, deletedAt: { not: null } },
			include,
		});
		return registro ? this.toDomain(registro) : null;
	}

	async restaurar(id: number): Promise<void> {
		const { carpeta } = await prisma.nota.findUniqueOrThrow({
			where: { id },
			select: { carpeta: { select: { deletedAt: true } } },
		});
		await prisma.nota.update({
			where: { id },
			data: {
				deletedAt: null,
				...(carpeta?.deletedAt && { carpetaId: null }),
			},
		});
	}

	async eliminarDefinitivo(id: number): Promise<void> {
		await prisma.nota.delete({ where: { id } });
	}

	async purgarEliminadas(antesDe: Date): Promise<number> {
		const { count } = await prisma.nota.deleteMany({
			where: { deletedAt: { lt: antesDe } },
		});
		return count;
	}

	async eliminar(id: number): Promise<void> {
		await prisma.nota.update({
			where: { id },
			data: { deletedAt: new Date() },
		});
	}

	async hacerPersonales(
		proyectoId: number,
	): Promise<{ organizacionId: number; usuarioIds: number[] } | null> {
		const [notas, carpetas] = await prisma.$transaction(async (tx) => {
			const n = await tx.nota.findMany({
				where: { proyectoId },
				select: { organizacionId: true, usuarioId: true },
			});
			const c = await tx.carpetaNota.findMany({
				where: { proyectoId, deletedAt: null },
				select: { organizacionId: true, usuarioId: true },
			});
			await tx.notaTag.deleteMany({ where: { nota: { proyectoId } } });
			await tx.nota.updateMany({
				where: { proyectoId },
				data: { organizacionId: null, proyectoId: null, carpetaId: null },
			});
			await tx.carpetaNota.updateMany({
				where: { proyectoId, deletedAt: null },
				data: { deletedAt: new Date() },
			});
			return [n, c];
		});
		const organizacionId =
			notas.find((n) => n.organizacionId !== null)?.organizacionId ??
			carpetas.find((c) => c.organizacionId !== null)?.organizacionId ??
			null;
		if (organizacionId === null) return null;
		const usuarioIds = [
			...new Set([
				...notas.map((n) => n.usuarioId),
				...carpetas.map((c) => c.usuarioId),
			]),
		];
		return { organizacionId, usuarioIds };
	}
}
