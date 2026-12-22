import { UsuarioNoEncontradoError } from "../../domain/error/UsuarioNoEncontradoError";
import type { UsuarioRepository } from "../../domain/repository/UsuarioRepository";
import type { PerfilPropioDto } from "../dtos/PerfilPropioDto";

export class ObtenerPerfilUseCase {
	constructor(private readonly usuarioRepository: UsuarioRepository) {}

	async ejecutar(id: number): Promise<PerfilPropioDto> {
		const usuario = await this.usuarioRepository.buscarPorId(id);
		if (!usuario) {
			throw new UsuarioNoEncontradoError();
		}
		return { fechaNacimiento: usuario.getFechaNacimiento() };
	}
}
