import { InvitacionNoEncontradaError } from "../../domain/error/InvitacionNoEncontradaError";
import { InvitacionNoVigenteError } from "../../domain/error/InvitacionNoVigenteError";
import type { InvitacionRepository } from "../../domain/repository/InvitacionRepository";
import type { OrganizacionRepository } from "../../domain/repository/OrganizacionRepository";
import type { TipoMiembro } from "../../domain/Miembro";
import { buscarConPermiso } from "./buscarConPermiso";
import { permisoInvitar } from "./permisoInvitar";

/** Para reenviar o cancelar: como admin y con la invitación aún pendiente. */
export async function buscarInvitacionPendiente(
	repos: {
		organizaciones: OrganizacionRepository;
		invitaciones: InvitacionRepository;
	},
	usuarioId: number,
	organizacionId: number,
	id: number,
	tipo: TipoMiembro,
) {
	const { organizacion } = await buscarConPermiso(
		repos.organizaciones,
		usuarioId,
		organizacionId,
		permisoInvitar(tipo),
	);
	const invitacion = await repos.invitaciones.buscarPorId(organizacionId, id);
	// La del otro tipo no existe para quien no gestiona ese tipo.
	if (invitacion?.getTipo() !== tipo) throw new InvitacionNoEncontradaError();
	if (!invitacion.isPendiente()) throw new InvitacionNoVigenteError();
	return { organizacion, invitacion };
}
