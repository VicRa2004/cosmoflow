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
		return this.deOrganizacion(tarea.organizacionId);
	}

	async deOrganizacion(organizacionId: number): Promise<number[]> {
		const miembros = await prisma.miembroOrganizacion.findMany({
			where: { organizacionId, tipo: "interno" },
			select: { usuarioId: true },
		});
		return miembros.map((m) => m.usuarioId);
	}

	async adminsDeOrganizacion(organizacionId: number): Promise<number[]> {
		const admins = await prisma.miembroOrganizacion.findMany({
			where: { organizacionId, tipo: "interno", isAdmin: true },
			select: { usuarioId: true },
		});
		return admins.map((m) => m.usuarioId);
	}
}
