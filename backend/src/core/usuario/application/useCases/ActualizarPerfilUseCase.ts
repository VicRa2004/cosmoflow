import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import { UsuarioNoEncontradoError } from "../../domain/error/UsuarioNoEncontradoError";
import type { UsuarioRepository } from "../../domain/repository/UsuarioRepository";
import type { PerfilPropioDto } from "../dtos/PerfilPropioDto";

export class ActualizarPerfilUseCase {
	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly eventBus: EventBus,
		private readonly uow: UnitOfWork,
	) {}

	async ejecutar(
		id: number,
		fechaNacimiento: string | null,
		hoy?: string,
	): Promise<PerfilPropioDto> {
		const usuario = await this.usuarioRepository.buscarPorId(id);
		if (!usuario) {
			throw new UsuarioNoEncontradoError();
		}

		usuario.cambiarFechaNacimiento(fechaNacimiento, hoy);

		const guardado = await this.uow.ejecutar(async () => {
			const actualizado = await this.usuarioRepository.actualizar(usuario);
			await this.eventBus.publishAll(usuario.pullDomainEvents());
			return actualizado;
		});

		return { fechaNacimiento: guardado.getFechaNacimiento() };
	}
}
