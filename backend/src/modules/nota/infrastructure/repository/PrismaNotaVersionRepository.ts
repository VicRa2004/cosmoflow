import { prisma } from "@/core/config/prisma";
import type { NotaVersionRepository } from "../../domain/repository/NotaVersionRepository";

const RECIENTE_PRIMERO = [
	{ createdAt: "desc" as const },
	{ id: "desc" as const },
];

export class PrismaNotaVersionRepository implements NotaVersionRepository {
	listar(notaId: number) {
		return prisma.notaVersion.findMany({
			where: { notaId },
			orderBy: RECIENTE_PRIMERO,
			select: { id: true, titulo: true, editadaEn: true },
		});
	}

	buscar(notaId: number, id: number) {
		return prisma.notaVersion.findFirst({
			where: { id, notaId },
			select: { id: true, titulo: true, contenido: true, editadaEn: true },
		});
	}

	async ultimaGuardada(notaId: number) {
		const ultima = await prisma.notaVersion.findFirst({
			where: { notaId },
			orderBy: RECIENTE_PRIMERO,
			select: { createdAt: true },
		});
		return ultima?.createdAt ?? null;
	}

	async eliminarTodas(notaId: number) {
		await prisma.notaVersion.deleteMany({ where: { notaId } });
		// La respuesta del alta, guardada para reintentos (`idempotencia`), también lo lleva.
		// `carpetaId` distingue una nota de una tarea con el mismo id.
		await prisma.$executeRaw`
			UPDATE "clave_idempotencia"
			SET "cid_respuesta" = jsonb_set("cid_respuesta", '{contenido}', '""')
			WHERE "cid_respuesta"->>'id' = ${String(notaId)}
				AND jsonb_exists("cid_respuesta", 'contenido')
				AND jsonb_exists("cid_respuesta", 'carpetaId')`;
	}

	async guardar(
		notaId: number,
		version: { titulo: string; contenido: string; editadaEn: Date },
		tope: number,
	) {
		await prisma.notaVersion.create({ data: { notaId, ...version } });
		const sobrantes = await prisma.notaVersion.findMany({
			where: { notaId },
			orderBy: RECIENTE_PRIMERO,
			skip: tope,
			select: { id: true },
		});
		if (sobrantes.length > 0) {
			await prisma.notaVersion.deleteMany({
				where: { id: { in: sobrantes.map((v) => v.id) } },
			});
		}
	}
}
