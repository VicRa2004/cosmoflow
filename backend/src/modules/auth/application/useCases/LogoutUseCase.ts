import { BaseError } from "@/core/shared/domain/error/BaseError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";
import type { TokenService } from "../../domain/service/TokenService";
import type { RefreshTokenRepository } from "../../domain/repository/RefreshTokenRepository";

export class LogoutUseCase {
	constructor(
		private readonly tokenService: TokenService,
		private readonly refreshTokenRepo: RefreshTokenRepository,
	) {}

	/**
	 * Revoca el refresh token proporcionado para invalidar la sesión.
	 * El access token seguirá siendo válido hasta que expire (máx 15 min),
	 * pero no se podrá obtener uno nuevo sin un refresh token válido.
	 */
	async ejecutar(refreshToken: string): Promise<void> {
		const tokenHash = this.tokenService.hashearRefreshToken(refreshToken);
		const tokenGuardado =
			await this.refreshTokenRepo.buscarValidoPorHash(tokenHash);

		if (!tokenGuardado) {
			throw new BaseError("Refresh token inválido", 400, {
				codigo: CODIGOS_ERROR.TOKEN_INVALIDO,
			});
		}

		await this.refreshTokenRepo.revocarPorId(tokenGuardado.id);
	}
}
