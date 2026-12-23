import type { InvitacionRepository } from "../../domain/repository/InvitacionRepository";
import type { OrganizacionRepository } from "../../domain/repository/OrganizacionRepository";
import type { InvitacionDto } from "../dtos/InvitacionDto";
import { InvitacionMapper } from "../mappers/InvitacionMapper";
import type { TipoMiembro } from "../../domain/Miembro";
import { buscarConPermiso } from "./buscarConPermiso";
import { permisoInvitar } from "./permisoInvitar";

/** Invitaciones pendientes de la organización. Solo el administrador. */
export class ObtenerInvitacionesUseCase {
	constructor(
		private readonly organizacionRepository: OrganizacionRepository,
		private readonly invitacionRepository: InvitacionRepository,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		tipo: TipoMiembro = "interno",
	): Promise<InvitacionDto[]> {
		await buscarConPermiso(
			this.organizacionRepository,
			usuarioId,
			organizacionId,
			permisoInvitar(tipo),
		);
		const pendientes = await this.invitacionRepository.buscarPendientes(
			organizacionId,
			tipo,
		);
		return pendientes.map(InvitacionMapper.toDto);
	}
}
