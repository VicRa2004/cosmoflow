import { MiembroNoEncontradoError } from "../../domain/error/MiembroNoEncontradoError";
import { PermisoNoRepartibleError } from "../../domain/error/PermisoNoRepartibleError";
import { RolNoEncontradoError } from "../../domain/error/RolNoEncontradoError";
import {
	permisosEfectivos,
	puedeRepartir,
} from "../../domain/permisosOrganizacion";
import type { OrganizacionRepository } from "../../domain/repository/OrganizacionRepository";
import type { RolOrganizacionRepository } from "../../domain/repository/RolOrganizacionRepository";
import { buscarConPermiso } from "./buscarConPermiso";

/**
 * Reemplaza los roles de un miembro (RN-14: varios, o ninguno). Solo da o quita roles
 * cuyos permisos tiene quien asigna: nadie se sube (ni sube a otro) por encima de sí.
 */
export class AsignarRolesUseCase {
	constructor(
		private readonly organizacionRepository: OrganizacionRepository,
		private readonly rolRepository: RolOrganizacionRepository,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		objetivoId: number,
		rolIds: number[],
	): Promise<void> {
		const gestor = await buscarConPermiso(
			this.organizacionRepository,
			usuarioId,
			organizacionId,
			"roles:gestionar",
		);
		if (
			!(await this.organizacionRepository.buscarPorId(
				objetivoId,
				organizacionId,
			))
		) {
			throw new MiembroNoEncontradoError();
		}
		const ids = [...new Set(rolIds)];
		if (!(await this.rolRepository.sonRolesDe(organizacionId, ids))) {
			throw new RolNoEncontradoError();
		}
		const actuales = new Set(
			(await this.organizacionRepository.buscarMiembros(organizacionId))
				.find((m) => m.usuarioId === objetivoId)
				?.roles.map((r) => r.id) ?? [],
		);
		const cambiados = new Set(
			[...ids, ...actuales].filter(
				(id) => ids.includes(id) !== actuales.has(id),
			),
		);
		const propios = permisosEfectivos(gestor);
		const roles = await this.rolRepository.buscar(organizacionId);
		for (const { rol } of roles) {
			if (
				cambiados.has(rol.getId()) &&
				!puedeRepartir(propios, rol.getPermisos())
			) {
				throw new PermisoNoRepartibleError();
			}
		}
		await this.rolRepository.asignar(organizacionId, objetivoId, ids);
	}
}
