import type { Prisma } from "@/generated/prisma/client";

export const filtroPersonal = (
	usuarioId: number,
): Prisma.RecordatorioWhereInput => ({
	organizacionId: null,
	usuarioId,
});

export const filtroOrganizacion = (
	usuarioId: number,
	organizacionId?: number,
): Prisma.RecordatorioWhereInput => ({
	organizacionId: organizacionId ?? { not: null },
	organizacion: {
		deletedAt: null,
		miembros: { some: { usuarioId, tipo: "interno" } },
	},
	OR: [
		{ paraTodos: true },
		{ usuarioId },
		{ destinatarios: { some: { usuarioId } } },
		{ organizacion: { miembros: { some: { usuarioId, isAdmin: true } } } },
	],
});

/** Misma visibilidad que `PrismaRecordatorioRepository.listarVisibles`, en una sola consulta. */
export const visiblePara = (
	usuarioId: number,
): Prisma.RecordatorioWhereInput => ({
	OR: [filtroPersonal(usuarioId), filtroOrganizacion(usuarioId)],
});
