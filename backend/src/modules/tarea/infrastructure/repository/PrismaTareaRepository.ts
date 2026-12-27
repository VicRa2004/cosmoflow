import { prisma } from "@/core/config/prisma";
import type { Paginacion } from "@/core/shared/domain/Paginacion";
import type { Prisma } from "@/generated/prisma/client";
import type {
	AmbitoTareas,
	EstadisticasTareas,
	GrupoTareas,
	PendientesFiltros,
	TareaFiltros,
	TipoDestinoPendiente,
	TareaRepository,
} from "../../domain/repository/TareaRepository";
import { visiblePara } from "./visiblePara";
import {
	type DatosTarea,
	ESTADOS_TAREA,
	type EstadoTarea,
	type OrdenTareas,
	PRIORIDADES_TAREA,
	Tarea,
} from "../../domain/Tarea";

// Los tags borrados siguen en `tarea_tag`, pero ya no forman parte de la tarea.
const include = {
	tags: { where: { tag: { deletedAt: null } }, select: { tagId: true } },
	responsables: {
		select: { usuarioId: true, asignadoPorId: true },
		orderBy: { usuarioId: "asc" },
	},
	menciones: { select: { usuarioId: true } },
	// Las que están en la papelera conservan la fila pero no cuentan (#229).
	dependencias: {
		where: { dependeDe: { deletedAt: null } },
		select: { dependeDe: { select: { id: true, titulo: true, estado: true } } },
		orderBy: { dependeDeId: "asc" },
	},
	subtareas: {
		select: { id: true, titulo: true, completada: true },
		orderBy: [{ orden: "asc" }, { id: "asc" }],
	},
} satisfies Prisma.TareaInclude;

type PrismaTareaRecord = Prisma.TareaGetPayload<{ include: typeof include }>;
type PrismaTareaLectura = Omit<PrismaTareaRecord, "contenido"> & {
	contenido?: string;
};

const aLista = <T>(valor: T | T[] | undefined): T[] | undefined =>
	valor === undefined ? undefined : Array.isArray(valor) ? valor : [valor];

/** `@db.Date` llega como medianoche UTC: el día ISO es su parte de fecha. */
const aDia = (fecha: Date | null) => fecha?.toISOString().slice(0, 10) ?? null;
const aFecha = (dia: string | null) => (dia ? new Date(dia) : null);

const ABIERTAS = {
	in: ["pendiente" as const, "en_progreso" as const, "en_revision" as const],
};

/**
 * Las que asignó a otros y aún ve. Las asignaciones anteriores a guardar quién
 * asignó cuentan como de quien creó la tarea.
 */
const asignadasPor = (usuarioId: number): Prisma.TareaWhereInput => ({
	AND: [
		{
			responsables: {
				some: {
					usuarioId: { not: usuarioId },
					OR: [
						{ asignadoPorId: usuarioId },
						{ asignadoPorId: null, tarea: { usuarioId } },
					],
				},
			},
		},
		visiblePara(usuarioId),
	],
});

/**
 * «En revisión» que le toca revisar, con la misma regla que `Tarea.getRevisorIds`:
 * el revisor elegido; sin él, quien asignó a algún responsable; si nadie consta, quien la creó.
 */
const porRevisarDe = (usuarioId: number): Prisma.TareaWhereInput => ({
	AND: [
		{ estado: "en_revision" },
		{
			OR: [
				{ revisorId: usuarioId },
				{
					revisorId: null,
					responsables: { some: { asignadoPorId: usuarioId } },
				},
				{
					revisorId: null,
					usuarioId,
					responsables: { none: { asignadoPorId: { not: null } } },
				},
			],
		},
		visiblePara(usuarioId),
	],
});

/** Las personales son las suyas sin organización: las que movió ya no. */
const dondeAmbito = (ambito: AmbitoTareas): Prisma.TareaWhereInput => {
	if ("usuarioId" in ambito) {
		return { usuarioId: ambito.usuarioId, organizacionId: null };
	}
	if ("responsableId" in ambito) {
		const base: Prisma.TareaWhereInput = {
			responsables: { some: { usuarioId: ambito.responsableId } },
		};
		return ambito.en ? { AND: [base, ambito.en] } : base;
	}
	if ("asignadorId" in ambito) {
		const base = asignadasPor(ambito.asignadorId);
		return ambito.en ? { AND: [base, ambito.en] } : base;
	}
	if ("revisorId" in ambito) {
		const base = porRevisarDe(ambito.revisorId);
		return ambito.en ? { AND: [base, ambito.en] } : base;
	}
	if ("organizacionId" in ambito) {
		return { ...ambito, equipoId: null, proyectoId: null };
	}
	return ambito;
};

/** Fijadas primero, luego vencimiento más próximo (sin fecha al final) y, a igual fecha, prioridad (RN-43). */
const ORDEN_POR_VENCIMIENTO: Prisma.TareaOrderByWithRelationInput[] = [
	{ fijada: "desc" },
	{ fechaVencimiento: { sort: "asc", nulls: "last" } },
	// El enum de Postgres ordena por declaración: baja < media < alta.
	{ prioridad: "desc" },
	{ id: "asc" },
];

const orderByTareas = (
	orden?: OrdenTareas,
	estados?: EstadoTarea[],
): Prisma.TareaOrderByWithRelationInput[] => {
	const soloCompletadas = estados?.length === 1 && estados[0] === "completada";
	switch (orden) {
		case "vencimiento_desc":
			return [
				{ fijada: "desc" },
				{ fechaVencimiento: { sort: "desc", nulls: "last" } },
				{ prioridad: "desc" },
				{ id: "desc" },
			];
		case "recientes":
			return soloCompletadas
				? [
						{ fijada: "desc" },
						{ completadaEn: { sort: "desc", nulls: "last" } },
						{ updatedAt: { sort: "desc", nulls: "last" } },
						{ createdAt: "desc" },
						{ id: "desc" },
					]
				: [{ fijada: "desc" }, { createdAt: "desc" }, { id: "desc" }];
		case "antiguas":
			return soloCompletadas
				? [
						{ fijada: "desc" },
						{ completadaEn: { sort: "asc", nulls: "last" } },
						{ createdAt: "asc" },
						{ id: "asc" },
					]
				: [{ fijada: "desc" }, { createdAt: "asc" }, { id: "asc" }];
		default:
			return ORDEN_POR_VENCIMIENTO;
	}
};

const dondeTipoPendiente = (
	tipo: TipoDestinoPendiente,
): Prisma.TareaWhereInput => {
	switch (tipo) {
		case "personal":
			return { organizacionId: null };
		case "organizacion":
			return {
				organizacionId: { not: null },
				equipoId: null,
				proyectoId: null,
			};
		case "equipo":
			return { equipoId: { not: null } };
		case "proyecto":
			return { proyectoId: { not: null } };
	}
};

export class PrismaTareaRepository implements TareaRepository {
	private toDomain(raw: PrismaTareaLectura): Tarea {
		return Tarea.reconstituir(
			raw.id,
			raw.usuarioId,
			{
				titulo: raw.titulo,
				contenido: raw.contenido ?? "",
				estado: raw.estado,
				prioridad: raw.prioridad,
				fechaInicio: aDia(raw.fechaInicio),
				fechaVencimiento: aDia(raw.fechaVencimiento),
				color: raw.color,
				isFijada: raw.fijada,
				tagIds: raw.tags.map((t) => t.tagId),
				dependeDeIds: raw.dependencias.map((d) => d.dependeDe.id),
				recurrencia: raw.recurrencia,
				revisorId: raw.revisorId,
				subtareas: raw.subtareas.map((s) => ({
					id: s.id,
					titulo: s.titulo,
					completada: s.completada,
				})),
			},
			{
				organizacionId: raw.organizacionId,
				equipoId: raw.equipoId,
				proyectoId: raw.proyectoId,
			},
			raw.responsables.map((r) => r.usuarioId),
			raw.menciones.map((m) => m.usuarioId),
			raw.dependencias.map((d) => d.dependeDe),
			Object.fromEntries(
				raw.responsables.flatMap((r) =>
					r.asignadoPorId === null ? [] : [[r.usuarioId, r.asignadoPorId]],
				),
			),
			raw.version,
		);
	}

	private columnas(datos: DatosTarea) {
		return {
			titulo: datos.titulo,
			contenido: datos.contenido,
			estado: datos.estado,
			prioridad: datos.prioridad,
			fechaInicio: aFecha(datos.fechaInicio),
			fechaVencimiento: aFecha(datos.fechaVencimiento),
			color: datos.color,
			fijada: datos.isFijada,
			recurrencia: datos.recurrencia,
			revisorId: datos.revisorId,
		};
	}

	async buscar(
		ambito: AmbitoTareas,
		{
			pagina,
			limite,
			busqueda,
			estado,
			prioridad,
			tagId,
			fijada,
			responsableId,
			bloqueada,
			sinAsignar,
			venceDesde,
			venceHasta,
			actualizadaDesde,
			incluirContenido = true,
			orden,
		}: TareaFiltros,
	): Promise<Paginacion<Tarea>> {
		const estados = aLista(estado);
		const prioridades = aLista(prioridad);
		const tagIds = aLista(tagId);
		const condiciones: Prisma.TareaWhereInput[] = [dondeAmbito(ambito)];

		if (responsableId !== undefined) {
			condiciones.push({
				responsables: { some: { usuarioId: responsableId } },
			});
		}
		if (sinAsignar) {
			condiciones.push({ responsables: { none: {} } });
		}
		if (bloqueada !== undefined) {
			const dependenciaPendiente: Prisma.DependenciaTareaWhereInput = {
				dependeDe: {
					deletedAt: null,
					estado: { notIn: ["completada", "cancelada"] },
				},
			};
			condiciones.push({
				dependencias: bloqueada
					? { some: dependenciaPendiente }
					: { none: dependenciaPendiente },
			});
		}
		if (tagIds && tagIds.length > 0) {
			// Intersección (AND): la tarea debe tener todos los tags solicitados.
			for (const id of tagIds) {
				condiciones.push({
					tags: { some: { tagId: id, tag: { deletedAt: null } } },
				});
			}
		}
		if (venceDesde || venceHasta) {
			condiciones.push({
				fechaVencimiento: {
					...(venceDesde && { gte: new Date(venceDesde) }),
					...(venceHasta && { lte: new Date(venceHasta) }),
				},
			});
		}
		if (actualizadaDesde) {
			condiciones.push({
				OR: [
					{ updatedAt: { gte: actualizadaDesde } },
					{ updatedAt: null, createdAt: { gte: actualizadaDesde } },
				],
			});
		}

		return this.paginar(
			{
				AND: condiciones,
				deletedAt: null,
				...(busqueda && {
					titulo: { contains: busqueda, mode: "insensitive" },
				}),
				...(estados &&
					estados.length > 0 && {
						estado: estados.length === 1 ? estados[0] : { in: estados },
					}),
				...(prioridades &&
					prioridades.length > 0 && {
						prioridad:
							prioridades.length === 1 ? prioridades[0] : { in: prioridades },
					}),
				...(fijada !== undefined && { fijada }),
			},
			orderByTareas(orden, estados),
			pagina,
			limite,
			incluirContenido,
		);
	}

	async buscarPendientes(
		usuarioId: number,
		{
			pagina,
			limite,
			sinRevision,
			todas,
			venceDesde,
			venceHasta,
			sinFecha,
			tipo,
			organizacionId,
			equipoId,
			proyectoId,
			prioridad,
			estado,
			tagId,
			incluirContenido = true,
		}: PendientesFiltros,
	): Promise<Paginacion<Tarea>> {
		const condiciones: Prisma.TareaWhereInput[] = [
			todas
				? visiblePara(usuarioId)
				: {
						OR: [
							{ usuarioId, organizacionId: null },
							{ responsables: { some: { usuarioId } } },
						],
					},
			{ deletedAt: null },
			estado
				? { estado }
				: {
						estado: sinRevision
							? { in: ["pendiente", "en_progreso"] }
							: ABIERTAS,
					},
		];

		if (sinFecha) {
			condiciones.push({ fechaVencimiento: null });
		} else if (venceDesde || venceHasta) {
			condiciones.push({
				fechaVencimiento: {
					...(venceDesde && { gte: new Date(venceDesde) }),
					...(venceHasta && { lte: new Date(venceHasta) }),
				},
			});
		}

		if (tipo) {
			condiciones.push(dondeTipoPendiente(tipo));
		}

		if (organizacionId !== undefined) {
			condiciones.push({ organizacionId, equipoId: null, proyectoId: null });
		} else if (equipoId !== undefined) {
			condiciones.push({ equipoId });
		} else if (proyectoId !== undefined) {
			condiciones.push({ proyectoId });
		}

		if (prioridad) {
			condiciones.push({ prioridad });
		}

		if (tagId !== undefined) {
			condiciones.push({
				tags: { some: { tagId, tag: { deletedAt: null } } },
			});
		}

		return this.paginar(
			{ AND: condiciones },
			ORDEN_POR_VENCIMIENTO,
			pagina,
			limite,
			incluirContenido,
		);
	}

	async buscarCalendario(
		usuarioId: number,
		desde: string,
		hasta: string,
	): Promise<Tarea[]> {
		const rango = { gte: new Date(desde), lte: new Date(hasta) };
		const registros = await prisma.tarea.findMany({
			where: {
				deletedAt: null,
				AND: [
					{
						OR: [
							{ fechaVencimiento: rango },
							{ fechaVencimiento: null, fechaInicio: rango },
						],
					},
					visiblePara(usuarioId),
				],
			},
			include,
			orderBy: ORDEN_POR_VENCIMIENTO,
			// shortcut: tope de 500 tareas por rango, paginar si un mes llega a tener más
			take: 500,
		});
		return registros.map((registro) => this.toDomain(registro));
	}

	private async paginar(
		where: Prisma.TareaWhereInput,
		orderBy: Prisma.TareaOrderByWithRelationInput[],
		pagina: number,
		limite: number,
		incluirContenido = true,
	): Promise<Paginacion<Tarea>> {
		const [registros, totalElementos] = await prisma.$transaction([
			incluirContenido
				? prisma.tarea.findMany({
						where,
						include,
						orderBy,
						skip: (pagina - 1) * limite,
						take: limite,
					})
				: prisma.tarea.findMany({
						where,
						include,
						omit: { contenido: true },
						orderBy,
						skip: (pagina - 1) * limite,
						take: limite,
					}),
			prisma.tarea.count({ where }),
		]);

		return {
			datos: registros.map((registro) => this.toDomain(registro)),
			pagina,
			totalElementos,
			totalPaginas: Math.ceil(totalElementos / limite),
		};
	}

	async contar(
		ambito: { organizacionId: number } | GrupoTareas,
	): Promise<EstadisticasTareas> {
		const where = { ...dondeAmbito(ambito), deletedAt: null };
		const abiertas = { ...where, estado: ABIERTAS };
		const porUsuario = (tarea: Prisma.TareaWhereInput) =>
			prisma.tareaResponsable.groupBy({
				by: ["usuarioId"],
				where: { tarea },
				_count: true,
			});
		const [estados, prioridades, vencidas, abiertasDe, completadasDe] =
			await prisma.$transaction([
				prisma.tarea.groupBy({
					by: ["estado"],
					where,
					_count: true,
					orderBy: { estado: "asc" },
				}),
				prisma.tarea.groupBy({
					by: ["prioridad"],
					where: abiertas,
					_count: true,
					orderBy: { prioridad: "asc" },
				}),
				prisma.tarea.count({
					where: {
						...abiertas,
						// Hoy como medianoche UTC, igual que llega `@db.Date`.
						fechaVencimiento: { lt: aFecha(aDia(new Date())) ?? undefined },
					},
				}),
				porUsuario(abiertas),
				porUsuario({ ...where, estado: "completada" }),
			]);

		const porEstado = Object.fromEntries(
			ESTADOS_TAREA.map((e) => [
				e,
				estados.find((g) => g.estado === e)?._count ?? 0,
			]),
		) as EstadisticasTareas["porEstado"];
		const usuarios = new Map<
			number,
			{ abiertas: number; completadas: number }
		>();
		for (const g of abiertasDe)
			usuarios.set(g.usuarioId, { abiertas: g._count, completadas: 0 });
		for (const g of completadasDe)
			usuarios.set(g.usuarioId, {
				abiertas: usuarios.get(g.usuarioId)?.abiertas ?? 0,
				completadas: g._count,
			});

		return {
			total: Object.values(porEstado).reduce((a, b) => a + b, 0),
			porEstado,
			abiertasPorPrioridad: Object.fromEntries(
				PRIORIDADES_TAREA.map((p) => [
					p,
					prioridades.find((g) => g.prioridad === p)?._count ?? 0,
				]),
			) as EstadisticasTareas["abiertasPorPrioridad"],
			vencidas,
			porResponsable: [...usuarios]
				.map(([usuarioId, n]) => ({ usuarioId, ...n }))
				.sort((a, b) => b.abiertas - a.abiertas),
		};
	}

	async buscarPorId(id: number): Promise<Tarea | null> {
		const registro = await prisma.tarea.findFirst({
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

	private responsables(tarea: Tarea) {
		const asignadoPor = tarea.getAsignadoPor();
		return tarea.getResponsableIds().map((usuarioId) => ({
			usuarioId,
			asignadoPorId: asignadoPor[usuarioId] ?? null,
		}));
	}

	async bloquear(id: number): Promise<void> {
		await prisma.$queryRaw`SELECT 1 FROM "tarea" WHERE "tar_id" = ${id} FOR UPDATE`;
	}

	async crear(data: Tarea): Promise<Tarea> {
		const datos = data.getDatos();
		const registro = await prisma.tarea.create({
			data: {
				usuarioId: data.getUsuarioId(),
				...data.getUbicacion(),
				...this.columnas(datos),
				tags: { create: datos.tagIds.map((tagId) => ({ tagId })) },
				dependencias: {
					createMany: {
						data: datos.dependeDeIds.map((dependeDeId) => ({ dependeDeId })),
					},
				},
				responsables: {
					createMany: {
						data: this.responsables(data),
					},
				},
				menciones: {
					createMany: {
						data: data.getMencionIds().map((usuarioId) => ({ usuarioId })),
					},
				},
				subtareas: {
					createMany: {
						data: datos.subtareas.map((sub, orden) => ({
							titulo: sub.titulo,
							completada: sub.completada,
							orden,
						})),
					},
				},
			},
			include,
		});
		return this.toDomain(registro);
	}

	async actualizar(data: Tarea): Promise<Tarea> {
		const datos = data.getDatos();
		// Solo quita las vivas: las de la papelera vuelven al restaurarlas. Fuera del
		// `update` porque el `deleteMany` anidado no admite filtrar por la relación.
		await prisma.dependenciaTarea.deleteMany({
			where: {
				tareaId: data.getId(),
				dependeDeId: { notIn: datos.dependeDeIds },
				dependeDe: { deletedAt: null },
			},
		});
		const registro = await prisma.tarea.update({
			where: { id: data.getId() },
			data: {
				...data.getUbicacion(),
				...this.columnas(datos),
				version: { increment: 1 },
				tags: {
					deleteMany: {},
					create: datos.tagIds.map((tagId) => ({ tagId })),
				},
				responsables: {
					deleteMany: {},
					createMany: {
						data: this.responsables(data),
					},
				},
				menciones: {
					deleteMany: {},
					createMany: {
						data: data.getMencionIds().map((usuarioId) => ({ usuarioId })),
					},
				},
				subtareas: this.sincronizarSubtareas(datos.subtareas),
				dependencias: {
					createMany: {
						data: datos.dependeDeIds.map((dependeDeId) => ({ dependeDeId })),
						skipDuplicates: true,
					},
				},
			},
			include,
		});
		return this.toDomain(registro);
	}

	/** Actualiza las que conservan id, borra las que ya no están y crea las nuevas. */
	private sincronizarSubtareas(subtareas: DatosTarea["subtareas"]) {
		const conOrden = subtareas.map((sub, orden) => ({ ...sub, orden }));
		const existentes = conOrden.filter((sub) => sub.id !== undefined);
		return {
			deleteMany: { id: { notIn: existentes.map((sub) => sub.id as number) } },
			updateMany: existentes.map(({ id, titulo, completada, orden }) => ({
				where: { id },
				data: { titulo, completada, orden },
			})),
			createMany: {
				data: conOrden
					.filter((sub) => sub.id === undefined)
					.map(({ titulo, completada, orden }) => ({
						titulo,
						completada,
						orden,
					})),
			},
		} satisfies Prisma.SubtareaUpdateManyWithoutTareaNestedInput;
	}

	async buscarPapelera(
		usuarioId: number,
		{ pagina, limite }: { pagina: number; limite: number },
	): Promise<Paginacion<Tarea>> {
		return this.paginar(
			{ ...visiblePara(usuarioId), deletedAt: { not: null } },
			[{ deletedAt: "desc" }, { id: "desc" }],
			pagina,
			limite,
		);
	}

	async buscarEliminadaPorId(id: number): Promise<Tarea | null> {
		const registro = await prisma.tarea.findFirst({
			where: { id, deletedAt: { not: null } },
			include,
		});
		return registro ? this.toDomain(registro) : null;
	}

	async restaurar(id: number): Promise<void> {
		await prisma.tarea.update({ where: { id }, data: { deletedAt: null } });
	}

	async eliminarDefinitivo(id: number): Promise<void> {
		await prisma.tarea.delete({ where: { id } });
	}

	async purgarEliminadas(antesDe: Date): Promise<number> {
		const { count } = await prisma.tarea.deleteMany({
			where: { deletedAt: { lt: antesDe } },
		});
		return count;
	}

	async eliminar(id: number): Promise<void> {
		await prisma.tarea.update({
			where: { id },
			data: { deletedAt: new Date() },
		});
	}

	async pasarAOrganizacion(grupo: GrupoTareas): Promise<void> {
		await prisma.tarea.updateMany({
			where: grupo,
			data: "equipoId" in grupo ? { equipoId: null } : { proyectoId: null },
		});
	}

	async depurarResponsables(grupo: GrupoTareas): Promise<void> {
		const miembros = { select: { usuarioId: true } } as const;
		// shortcut: filtra en memoria; pasar a SQL si un grupo llega a miles de responsables.
		const responsables = await prisma.tareaResponsable.findMany({
			where: {
				tarea:
					"equipoId" in grupo
						? {
								OR: [
									{ equipoId: grupo.equipoId },
									{
										proyecto: {
											equipos: { some: { equipoId: grupo.equipoId } },
										},
									},
								],
							}
						: { proyectoId: grupo.proyectoId },
			},
			select: {
				tareaId: true,
				usuarioId: true,
				tarea: {
					select: {
						equipo: { select: { miembros } },
						proyecto: {
							select: {
								integrantes: miembros,
								equipos: { select: { equipo: { select: { miembros } } } },
							},
						},
					},
				},
			},
		});
		const fuera = responsables.filter(({ usuarioId, tarea }) => {
			const ven = [
				...(tarea.equipo?.miembros ?? []),
				...(tarea.proyecto?.integrantes ?? []),
				...(tarea.proyecto?.equipos.flatMap((e) => e.equipo.miembros) ?? []),
			];
			return !ven.some((m) => m.usuarioId === usuarioId);
		});
		if (fuera.length === 0) return;
		await prisma.tareaResponsable.deleteMany({
			where: {
				OR: fuera.map(({ tareaId, usuarioId }) => ({ tareaId, usuarioId })),
			},
		});
	}
}
