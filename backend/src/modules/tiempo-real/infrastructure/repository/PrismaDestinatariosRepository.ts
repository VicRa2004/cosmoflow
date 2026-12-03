import { prisma } from "@/core/config/prisma";
import type { DestinatariosRepository } from "../../domain/Cambios";

/**
 * Personal: su dueño y sus responsables. Compartida: los miembros de su organización
 * (el aviso no lleva datos; cada cliente vuelve a pedir solo lo que puede ver).
 */
export class PrismaDestinatariosRepository implements DestinatariosRepository {
	async deTarea(tareaId: number): Promise<number[]> {
		// Sin filtrar `deletedAt`: borrarla también es un cambio que avisar.
		const tarea = await prisma.tarea.findUnique({
			where: { id: tareaId },
			select: {
				usuarioId: true,
				organizacionId: true,
				responsables: { select: { usuarioId: true } },
			},
		});
		if (!tarea) return [];
		if (tarea.organizacionId === null) {
			return [tarea.usuarioId, ...tarea.responsables.map((r) => r.usuarioId)];
		}
		const miembros = await prisma.miembroOrganizacion.findMany({
			where: { organizacionId: tarea.organizacionId },
			select: { usuarioId: true },
		});
		return miembros.map((m) => m.usuarioId);
	}
}
