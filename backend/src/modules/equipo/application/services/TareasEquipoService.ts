import type { AccesoOrganizacion } from "@/modules/organizacion";
import type {
	ContextoTareasEquipo,
	TareasEquipo,
} from "../../domain/TareasEquipo";
import type { EquipoRepository } from "../../domain/repository/EquipoRepository";

export class TareasEquipoService implements TareasEquipo {
	constructor(
		private readonly equipoRepository: EquipoRepository,
		private readonly acceso: AccesoOrganizacion,
	) {}

	async contexto(
		usuarioId: number,
		equipoId: number,
	): Promise<ContextoTareasEquipo | null> {
		const equipo = await this.equipoRepository.buscarSoloPorId(equipoId);
		const miembroIds = equipo?.getMiembros().map((m) => m.usuarioId) ?? [];
		if (!equipo) return null;
		const esMiembro = miembroIds.includes(usuarioId);
		const organizacionId = equipo.getOrganizacionId();
		if (esMiembro && equipo.puedeCrearTareas(usuarioId)) {
			return { organizacionId, miembroIds, puedeCrear: true };
		}
		// `tareas:asignar` reasigna las tareas del equipo aunque no sea miembro.
		const puedeAsignar =
			(await this.acceso.permisosDe(usuarioId, organizacionId))?.includes(
				"tareas:asignar",
			) ?? false;
		if (!esMiembro && !puedeAsignar) return null;
		return { organizacionId, miembroIds, puedeCrear: false, puedeAsignar };
	}
}
