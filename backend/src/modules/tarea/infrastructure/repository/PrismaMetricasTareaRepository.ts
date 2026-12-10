import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/core/config/prisma";
import type { FiltroMetricas, TareaMetrica } from "../../domain/metricas";
import type { MetricasTareaRepository } from "../../domain/repository/MetricasTareaRepository";
import { resuelta } from "../../domain/Tarea";
import { visiblePara } from "./visiblePara";

const DIA = 24 * 3_600_000;

/** Dónde: la organización (y su proyecto, equipo o responsable) o, sin ella, lo del usuario. */
function ambito(usuarioId: number, f: FiltroMetricas): Prisma.TareaWhereInput {
	const responsable = (id: number) => ({
		responsables: { some: { usuarioId: id } },
	});
	if (f.organizacionId === undefined) {
		return {
			OR: [{ usuarioId, organizacionId: null }, responsable(usuarioId)],
		};
	}
	return {
		organizacionId: f.organizacionId,
		...(f.proyectoId !== undefined && { proyectoId: f.proyectoId }),
		...(f.equipoId !== undefined && { equipoId: f.equipoId }),
		...(f.responsableId !== undefined && responsable(f.responsableId)),
	};
}

export class PrismaMetricasTareaRepository implements MetricasTareaRepository {
	async buscar(
		usuarioId: number,
		filtro: FiltroMetricas,
	): Promise<TareaMetrica[]> {
		// shortcut: se agrega en memoria; pasar a SQL (GROUP BY) si una organización supera ~20 000 tareas abiertas.
		const registros = await prisma.tarea.findMany({
			where: {
				deletedAt: null,
				AND: [
					visiblePara(usuarioId),
					ambito(usuarioId, filtro),
					{
						OR: [
							{ estado: { in: ["pendiente", "en_progreso", "en_revision"] } },
							{
								estado: "completada",
								completadaEn: {
									gte: new Date(filtro.desde),
									// `hasta` incluido: hasta el inicio del día siguiente.
									lt: new Date(new Date(filtro.hasta).getTime() + DIA),
								},
							},
						],
					},
				],
			},
			select: {
				organizacionId: true,
				proyectoId: true,
				estado: true,
				fechaVencimiento: true,
				createdAt: true,
				updatedAt: true,
				iniciadaEn: true,
				revisionEn: true,
				completadaEn: true,
				responsables: { select: { usuarioId: true } },
				dependencias: {
					where: { dependeDe: { deletedAt: null } },
					select: { dependeDe: { select: { estado: true } } },
				},
			},
		});
		return registros.map((r) => ({
			organizacionId: r.organizacionId,
			proyectoId: r.proyectoId,
			estado: r.estado,
			fechaVencimiento: r.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
			ultimaActividad: r.updatedAt ?? r.createdAt,
			iniciadaEn: r.iniciadaEn,
			revisionEn: r.revisionEn,
			completadaEn: r.completadaEn,
			responsableIds: r.responsables.map((x) => x.usuarioId),
			bloqueada: r.dependencias.some((d) => !resuelta(d.dependeDe.estado)),
		}));
	}
}
