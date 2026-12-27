import type { Context, Next } from "hono";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";
import { contexto } from "@/core/shared/infrastructure/contexto";
import { responderError } from "@/core/shared/infrastructure/http/respuestaError";
import { type Alcance, permiteAlcance } from "../../../domain/alcances";
import { PREFIJO_TOKEN_PERSONAL } from "../../../domain/repository/TokenPersonalRepository";
import type {
	AccessTokenPayload,
	TokenService,
} from "../../../domain/service/TokenService";

/** Cabecera opcional para identificar el cliente (p. ej. `clientInfo.name` desde MCP) cuando se autentica con token personal. */
export const CABECERA_CLIENTE_TOKEN = "X-Cosmoflow-Cliente";

/** Variables de contexto que publica este middleware para los siguientes handlers. */
export type AuthEnv = {
	Variables: {
		usuario: AccessTokenPayload;
		alcances: Alcance[] | null;
		tokenPersonalId: number | null;
		clienteNombre: string | null;
	};
};

type ResultadoTokenPersonal = AccessTokenPayload & {
	alcances?: Alcance[] | null;
	tokenPersonalId?: number;
	clienteNombre?: string;
};

/**
 * Middleware de autenticación mediante JWT o token personal.
 * Intercepta la petición para validar la existencia y validez de un token Bearer.
 * Si el token es válido, inyecta los datos del usuario decodificados en el contexto de Hono.
 *
 * @example
 * app.use("/api/*", authMiddleware.handle);
 * app.get("/api/perfil", authMiddleware.handle, controller.ejecutar.bind(controller));
 */
export class AuthMiddleware {
	constructor(
		private readonly tokenService: TokenService,
		private readonly tokensPersonales: {
			ejecutar(token: string): Promise<ResultadoTokenPersonal | null>;
		},
	) {}

	/**
	 * Manejador del middleware para Hono.
	 * Verifica el header 'Authorization', extrae el token y lo valida.
	 *
	 * @param {Context} c - Contexto de la petición de Hono (contiene req, res y variables de estado).
	 * @param {Next} next - Función asíncrona para ceder el control al siguiente middleware o controlador.
	 * @returns {Promise<Response | undefined>} Retorna una respuesta HTTP 401 si falla, o cede el control con `await next()`.
	 */
	handle = async (
		c: Context<AuthEnv>,
		next: Next,
	): Promise<Response | undefined> => {
		// En Hono, los headers se obtienen a través de c.req.header()
		const headerAuth = c.req.header("Authorization");

		if (!headerAuth?.startsWith("Bearer ")) {
			return responderError(c, 401, {
				error: "No se proporcionó un token de autenticación",
				codigo: CODIGOS_ERROR.NO_AUTENTICADO,
			});
		}

		const token = headerAuth.split(" ")[1];

		if (!token) {
			return responderError(c, 401, {
				error: "Token inválido",
				codigo: CODIGOS_ERROR.TOKEN_INVALIDO,
			});
		}

		// next() queda fuera del try: un error del controlador no es un token inválido.
		// En lugar de mutar req (ej. req.usuario), en Hono guardamos datos en el contexto
		// usando c.set() para que otros middlewares/controladores puedan leerlo con c.get()
		const resuelto = await this.resolverUsuario(token);
		if (!resuelto) {
			return responderError(c, 401, {
				error: "Token inválido o expirado",
				codigo: CODIGOS_ERROR.TOKEN_INVALIDO,
			});
		}
		const {
			alcances,
			tokenPersonalId,
			clienteNombre: nombreToken,
			...usuario
		} = resuelto;
		if (alcances && !permiteAlcance(alcances, c.req.method, c.req.path)) {
			return responderError(c, 403, {
				error:
					"Este token o conexión no tiene permiso para esta acción; cámbialo en Perfil → Tokens personales",
				codigo: CODIGOS_ERROR.SIN_ALCANCE,
			});
		}
		const esTokenPersonal = tokenPersonalId !== undefined;
		const clienteCabecera = esTokenPersonal
			? sanearCliente(c.req.header(CABECERA_CLIENTE_TOKEN))
			: undefined;
		const clienteNombre = esTokenPersonal
			? (clienteCabecera ?? sanearCliente(nombreToken))
			: undefined;

		c.set("usuario", usuario);
		c.set("alcances", alcances ?? null);
		c.set("tokenPersonalId", tokenPersonalId ?? null);
		c.set("clienteNombre", clienteNombre ?? null);
		contexto.completar({
			usuarioId: usuario.id,
			...(tokenPersonalId !== undefined && { tokenPersonalId }),
			...(clienteNombre !== undefined && { clienteNombre }),
		});

		await next(); // Siempre debe llevar await en Hono
	};

	/** Tras `handle`: un token personal robado no puede crear otros ni revocarlos. */
	soloSesion = async (
		c: Context,
		next: Next,
	): Promise<Response | undefined> => {
		const token = c.req.header("Authorization")?.split(" ")[1];
		if (token?.startsWith(PREFIJO_TOKEN_PERSONAL)) {
			return responderError(c, 403, {
				error: "Requiere iniciar sesión",
				codigo: CODIGOS_ERROR.REQUIERE_SESION,
			});
		}
		await next();
	};

	/** Un fallo de la BD no es un token inválido: sube como 500. */
	private async resolverUsuario(
		token: string,
	): Promise<ResultadoTokenPersonal | null> {
		if (token.startsWith(PREFIJO_TOKEN_PERSONAL)) {
			return this.tokensPersonales.ejecutar(token);
		}
		try {
			return this.tokenService.verificarToken(token);
		} catch {
			return null;
		}
	}
}

const sanearCliente = (valor?: string | null): string | undefined => {
	const limpio = valor?.trim().slice(0, 100);
	return limpio ? limpio : undefined;
};
