import { InvitacionDuplicadaError } from "../../domain/error/InvitacionDuplicadaError";
import { ProyectoNoEncontradoError } from "../../domain/error/ProyectoNoEncontradoError";
import { YaEsMiembroError } from "../../domain/error/YaEsMiembroError";
import { Invitacion } from "../../domain/Invitacion";
import type { InvitacionRepository } from "../../domain/repository/InvitacionRepository";
import type { OrganizacionRepository } from "../../domain/repository/OrganizacionRepository";
import type { InvitacionDto } from "../dtos/InvitacionDto";
import { InvitacionMapper } from "../mappers/InvitacionMapper";
import type { EmisorInvitaciones } from "../services/EmisorInvitaciones";
import { buscarConPermiso } from "./buscarConPermiso";
import { permisoInvitar } from "./permisoInvitar";

/** Invita por correo a una organización (RN-12), como interno o como cliente. */
export class InvitarUseCase {
	constructor(
		private readonly organizacionRepository: OrganizacionRepository,
		private readonly invitacionRepository: InvitacionRepository,
		private readonly emisor: EmisorInvitaciones,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		email: string,
		cliente?: { proyectoIds: number[] },
	): Promise<InvitacionDto> {
		const tipo = cliente ? "cliente" : "interno";
		const proyectoIds = [...new Set(cliente?.proyectoIds)];
		const { organizacion } = await buscarConPermiso(
			this.organizacionRepository,
			usuarioId,
			organizacionId,
			permisoInvitar(tipo),
		);
		if (
			await this.organizacionRepository.esMiembroPorEmail(organizacionId, email)
		) {
			throw new YaEsMiembroError();
		}
		if (
			await this.invitacionRepository.buscarPendientePorEmail(
				organizacionId,
				email,
			)
		) {
			throw new InvitacionDuplicadaError();
		}
		if (
			cliente &&
			!(await this.organizacionRepository.sonProyectos(
				organizacionId,
				proyectoIds,
			))
		) {
			throw new ProyectoNoEncontradoError();
		}

		const { token, tokenHash, expiraEn } = this.emisor.nuevoToken();
		const creada = await this.invitacionRepository.crear(
			Invitacion.crear({
				organizacionId,
				email,
				tokenHash,
				expiraEn,
				tipo,
				proyectoIds,
			}),
		);
		await this.emisor.enviar(
			creada.getEmail(),
			organizacion.getNombre(),
			token,
		);
		return InvitacionMapper.toDto(creada);
	}
}
