import { prisma } from "@/core/config/prisma";
import type { PreferenciasInterfaz } from "../../domain/PreferenciasInterfaz";
import type { PreferenciaRepository } from "../../domain/repository/PreferenciaRepository";

export class PrismaPreferenciaRepository implements PreferenciaRepository {
	async obtener(usuarioId: number): Promise<Partial<PreferenciasInterfaz>> {
		const fila = await prisma.preferenciaInterfaz.findUnique({
			where: { usuarioId },
		});
		// Lo escribió `guardar` con datos ya validados por el schema HTTP.
		return (fila?.datos ?? {}) as Partial<PreferenciasInterfaz>;
	}

	// Misma visibilidad que el listado de proyectos (lo comprueba el e2e).
	async proyectosVisibles(
		usuarioId: number,
		ids: number[],
	): Promise<Map<number, number>> {
		const esMiembro = { some: { usuarioId } };
		const proyectos = await prisma.proyecto.findMany({
			where: {
				id: { in: ids },
				deletedAt: null,
				organizacion: {
					deletedAt: null,
					miembros: { some: { usuarioId, tipo: "interno" } },
				},
				OR: [
					{
						organizacion: {
							miembros: { some: { usuarioId, isAdmin: true } },
						},
					},
					{ integrantes: esMiembro },
					{
						equipos: {
							some: { equipo: { deletedAt: null, miembros: esMiembro } },
						},
					},
				],
			},
			select: { id: true, organizacionId: true },
		});
		return new Map(proyectos.map((p) => [p.id, p.organizacionId]));
	}

	async guardar(usuarioId: number, datos: PreferenciasInterfaz): Promise<void> {
		await prisma.preferenciaInterfaz.upsert({
			where: { usuarioId },
			create: { usuarioId, datos: { ...datos } },
			update: { datos: { ...datos } },
		});
	}
}
