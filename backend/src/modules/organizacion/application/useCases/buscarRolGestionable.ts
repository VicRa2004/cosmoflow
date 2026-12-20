import { PermisoNoRepartibleError } from "../../domain/error/PermisoNoRepartibleError";
import { RolNoEncontradoError } from "../../domain/error/RolNoEncontradoError";
import type { OrganizacionRepository } from "../../domain/repository/OrganizacionRepository";
import type { RolOrganizacionRepository } from "../../domain/repository/RolOrganizacionRepository";
import {
	permisosEfectivos,
	puedeRepartir,
} from "../../domain/permisosOrganizacion";
import { buscarConPermiso } from "./buscarConPermiso";

/**
 * Para editar o borrar: con `roles:gestionar`, el rol de esta organización y sin
 * tocar permisos que quien gestiona no tiene (ni los del rol ni `nuevosPermisos`).
 */
export async function buscarRolGestionable(
	repos: {
		organizaciones: OrganizacionRepository;
		roles: RolOrganizacionRepository;
	},
	usuarioId: number,
	organizacionId: number,
	rolId: number,
	nuevosPermisos: readonly string[] = [],
) {
	const gestor = await buscarConPermiso(
		repos.organizaciones,
		usuarioId,
		organizacionId,
		"roles:gestionar",
	);
	const rol = await repos.roles.buscarPorId(organizacionId, rolId);
	if (!rol) throw new RolNoEncontradoError();
	const propios = permisosEfectivos(gestor);
	if (
		!puedeRepartir(propios, rol.getPermisos()) ||
		!puedeRepartir(propios, nuevosPermisos)
	) {
		throw new PermisoNoRepartibleError();
	}
	return rol;
}
