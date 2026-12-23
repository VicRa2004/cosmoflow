import { prisma } from "@/core/config/prisma";
import type { Adjunto, AmbitoAdjunto } from "../../domain/Adjunto";
import type { DestinoArchivo } from "../../domain/DestinoArchivo";
import type {
	AdjuntoRepository,
	Archivo,
} from "../../domain/repository/AdjuntoRepository";

const conAutor = { usuario: { select: { id: true, nombre: true } } } as const;
const aArchivo = ({
	usuario,
	...adjunto
}: Adjunto & { createdAt: Date; usuario: Archivo["autor"] }): Archivo => ({
	...adjunto,
	autor: usuario,
});

export class PrismaAdjuntoRepository implements AdjuntoRepository {
	crear(datos: Omit<Adjunto, "id">): Promise<Adjunto> {
		return prisma.adjunto.create({ data: datos });
	}

	buscarPorId(id: number): Promise<Adjunto | null> {
		return prisma.adjunto.findUnique({ where: { id } });
	}

	async buscarArchivo(id: number): Promise<Archivo | null> {
		const adjunto = await prisma.adjunto.findUnique({
			where: { id },
			include: conAutor,
		});
		return adjunto && aArchivo(adjunto);
	}

	async listarArchivos(destino: DestinoArchivo): Promise<Archivo[]> {
		const adjuntos = await prisma.adjunto.findMany({
			where: destino,
			include: conAutor,
			orderBy: { id: "desc" },
		});
		return adjuntos.map(aArchivo);
	}

	async listarDeTicket(
		ticketId: number,
		soloPublicos: boolean,
		id?: number,
	): Promise<Archivo[]> {
		const adjuntos = await prisma.adjunto.findMany({
			where: {
				id,
				ticketId,
				...(soloPublicos && {
					OR: [
						{ ticketMensajeId: null },
						{ ticketMensaje: { interno: false } },
					],
				}),
			},
			include: conAutor,
			orderBy: { id: "desc" },
		});
		return adjuntos.map(aArchivo);
	}

	// Consulta las tablas de tareas y notas sin importar sus módulos: solo el dato.
	// De quien tiene una nota cifrada no se borra nada: sus enlaces no se pueden leer (ADR 0008).
	// shortcut: recorre los contenidos por cada adjunto (sin índice); con muchos datos, guardar los enlaces en una tabla al guardar.
	buscarHuerfanos(
		antesDe: Date,
		limite: number,
	): Promise<{ id: number; clave: string }[]> {
		return prisma.$queryRaw<{ id: number; clave: string }[]>`
			SELECT a.adj_id AS id, a.adj_clave AS clave
			FROM adjunto a
			WHERE a.created_at < ${antesDe}
				AND a.adj_fktarea IS NULL
				AND a.adj_fknota IS NULL
				AND a.adj_fkticket IS NULL
				AND NOT EXISTS (
					SELECT 1 FROM tarea t
					WHERE t.tar_contenido ~ ('/api/adjuntos/' || a.adj_id || '([^0-9]|$)')
				)
				AND NOT EXISTS (
					SELECT 1 FROM nota n
					WHERE n.not_contenido ~ ('/api/adjuntos/' || a.adj_id || '([^0-9]|$)')
				)
				AND NOT EXISTS (
					SELECT 1 FROM nota c
					WHERE c.not_fkusuario = a.adj_fkusuario AND c.not_sobre IS NOT NULL
				)
			ORDER BY a.adj_id
			LIMIT ${limite}`;
	}

	async eliminar(id: number): Promise<void> {
		await prisma.adjunto.delete({ where: { id } });
	}

	async pasarAOrganizacion(
		organizacionId: number,
		grupo: { equipoId: number } | { proyectoId: number },
	): Promise<void> {
		await prisma.adjunto.updateMany({
			where: grupo,
			data: { organizacionId, equipoId: null, proyectoId: null },
		});
	}

	async compartir(
		usuarioId: number,
		adjuntoIds: number[],
		ambito: AmbitoAdjunto,
	): Promise<void> {
		if (adjuntoIds.length === 0) return;
		await prisma.adjunto.updateMany({
			where: {
				id: { in: adjuntoIds },
				usuarioId,
				organizacionId: null,
				equipoId: null,
				proyectoId: null,
			},
			data: ambito,
		});
	}
}
