import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/core/config/prisma";
import {
	type ActividadOrganizacion,
	type ActividadTarea,
	type ActividadTareaRepository,
	EVENTOS_ACTIVIDAD,
	type EntradaActividad,
} from "../../domain/repository/ActividadTareaRepository";
import { visiblePara } from "./visiblePara";

type Registro = {
	id: number;
	evento: string;
	datos: unknown;
	usuarioId: number | null;
	tokenPersonalId: number | null;
	clienteNombre: string | null;
	ocurridoEn: Date;
};

const usuariosCitados = (datos: unknown): number[] => {
	const ids = (datos as { usuarioIds?: unknown })?.usuarioIds;
	return Array.isArray(ids) ? ids.filter((id) => typeof id === "number") : [];
};

/** La página (sin el registro de más que dice si hay otra) y los nombres que cita. */
async function aPagina(
	registros: Registro[],
	limite: number,
): Promise<ActividadTarea> {
	const pagina = registros.slice(0, limite);
	const ids = [
		...new Set(
			pagina.flatMap((r) => [
				...(r.usuarioId === null ? [] : [r.usuarioId]),
				...usuariosCitados(r.datos),
			]),
		),
	];
	const usuarios = await prisma.usuario.findMany({
		where: { id: { in: ids } },
		select: { id: true, nombre: true },
	});
	return {
		datos: pagina.map(
			(r): EntradaActividad => ({
				id: r.id,
				evento: r.evento as EntradaActividad["evento"],
				datos: r.datos,
				actorId: r.usuarioId,
				tokenPersonalId: r.tokenPersonalId,
				clienteNombre: r.clienteNombre,
				ocurridoEn: r.ocurridoEn,
			}),
		),
		nombres: Object.fromEntries(usuarios.map((u) => [u.id, u.nombre])),
		hayMas: registros.length > limite,
	};
}

/** Lee la tabla `auditoria` (la llena el módulo auditoria con cada evento). */
export class PrismaActividadTareaRepository
	implements ActividadTareaRepository
{
	async listar(
		tareaId: number,
		{ antesDe, limite }: { antesDe?: number; limite: number },
	): Promise<ActividadTarea> {
		// shortcut: sin índice por `aud_datos->>'tareaId'` (filtra el índice de evento); añadir uno de expresión si la auditoría crece mucho.
		const registros = await prisma.auditoria.findMany({
			where: {
				evento: { in: [...EVENTOS_ACTIVIDAD] },
				datos: { path: ["tareaId"], equals: tareaId },
				...(antesDe ? { id: { lt: antesDe } } : {}),
			},
			orderBy: { id: "desc" },
			take: limite + 1,
		});
		return aPagina(registros, limite);
	}

	async listarOrganizacion(
		usuarioId: number,
		organizacionId: number,
		{ antesDe, limite }: { antesDe?: number; limite: number },
	): Promise<ActividadOrganizacion> {
		const tareas = await prisma.tarea.findMany({
			where: {
				organizacionId,
				deletedAt: null,
				AND: [visiblePara(usuarioId)],
			},
			select: { id: true, titulo: true },
		});
		if (tareas.length === 0) {
			return { datos: [], nombres: {}, tareas: {}, hayMas: false };
		}
		// shortcut: pasa los ids de todas las tareas visibles y recorre la auditoría de tareas sin índice por `tareaId` (como `listar`); índice de expresión o columna `organizacionId` en la auditoría si una organización llega a miles de tareas.
		const registros = await prisma.$queryRaw<Registro[]>`
			SELECT aud_id AS id, aud_evento AS evento, aud_datos AS datos,
				aud_usuario_id AS "usuarioId",
				aud_token_personal_id AS "tokenPersonalId",
				aud_cliente_nombre AS "clienteNombre",
				aud_ocurrido_en AS "ocurridoEn"
			FROM auditoria
			WHERE aud_evento = ANY(${[...EVENTOS_ACTIVIDAD]})
				AND aud_datos->>'tareaId' = ANY(${tareas.map((t) => String(t.id))})
				${antesDe ? Prisma.sql`AND aud_id < ${antesDe}` : Prisma.empty}
			ORDER BY aud_id DESC
			LIMIT ${limite + 1}`;
		const pagina = await aPagina(registros, limite);
		const citadas = new Set(
			pagina.datos.map((e) => (e.datos as { tareaId?: unknown }).tareaId),
		);
		return {
			...pagina,
			tareas: Object.fromEntries(
				tareas.filter((t) => citadas.has(t.id)).map((t) => [t.id, t.titulo]),
			),
		};
	}
}
