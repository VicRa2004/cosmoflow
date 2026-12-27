import {
	CLIENT_INFO_META_KEY,
	createMcpHandler,
	McpServer,
	TRACEPARENT_META_KEY,
} from "@modelcontextprotocol/server";
import type { Context } from "hono";
import { contexto } from "@/core/shared/infrastructure/contexto";
import { idDeTraza } from "@/core/shared/infrastructure/monitoreo";
import {
	type Alcance,
	type AuthEnv,
	CABECERA_CLIENTE_TOKEN,
} from "@/modules/auth";
import { type Api, registrarHerramientas } from "../../herramientas";
import { instrucciones } from "../../instrucciones";
import { skills } from "../../skills";

/** Despacha una petición contra la propia app, por ejemplo `app.request`. */
type Despachar = (
	ruta: string,
	init: RequestInit,
) => Response | Promise<Response>;

interface DatosPeticionMcp {
	cuerpo?: unknown;
	alcances: Alcance[] | null;
	soloCliente: boolean;
}

export class McpController {
	constructor(
		private readonly despachar: Despachar,
		private readonly esSoloCliente: (
			usuarioId: number,
		) => Promise<boolean> = async () => false,
	) {}

	/**
	 * Sin estado: cada petición crea su servidor. Sirve la spec 2026-07-28 y,
	 * para los clientes que aún hacen `initialize`, la 2025-11-25.
	 */
	private readonly handler = createMcpHandler(({ requestInfo }) => {
		const info = requestInfo ? this.peticiones.get(requestInfo) : undefined;
		const { cliente, traceparent } = datosDe(
			info?.cuerpo,
			requestInfo?.headers.get("traceparent"),
		);
		const servidor = new McpServer(
			{ name: "cosmoflow", version: "1.0.0" },
			{ instructions: instrucciones(cliente) },
		);
		registrarHerramientas(
			servidor,
			this.api(
				requestInfo?.headers.get("Authorization") ?? "",
				traceparent,
				cliente,
			),
			{
				alcances: info?.alcances ?? null,
				soloCliente: info?.soloCliente ?? false,
			},
		);
		skills.attach(servidor);
		return servidor;
	});

	/** Metadatos ya resueltos de cada petición, para la fábrica del servidor MCP. */
	private readonly peticiones = new WeakMap<Request, DatosPeticionMcp>();

	ejecutar = async (c: Context<AuthEnv>): Promise<Response> => {
		const peticion = c.req.raw;
		const cuerpo: unknown = await peticion
			.clone()
			.json()
			.catch(() => undefined);
		const { cliente } = datosDe(cuerpo, peticion.headers.get("traceparent"));
		if (cliente) {
			contexto.completar({ clienteNombre: cliente.trim().slice(0, 100) });
		}
		const usuario = c.get("usuario");
		const alcances = c.get("alcances") ?? null;
		const soloCliente = usuario ? await this.esSoloCliente(usuario.id) : false;
		this.peticiones.set(peticion, { cuerpo, alcances, soloCliente });
		if (cuerpo === undefined) return this.handler.fetch(peticion);
		return this.handler.fetch(peticion, { parsedBody: cuerpo });
	};

	/** Sin SSE ni sesiones (spec MCP: un servidor sin stream responde 405 al GET). */
	noAdmitido = (c: Context): Response => {
		c.header("Allow", "POST");
		return c.json({ error: "Método no admitido" }, 405);
	};

	private api(
		autorizacion: string,
		traceparent?: string,
		cliente?: string,
	): Api {
		return async (metodo, ruta, cuerpo) => {
			const multipart = cuerpo instanceof FormData;
			const res = await this.despachar(ruta, {
				method: metodo,
				headers: {
					Authorization: autorizacion,
					...(traceparent && { traceparent }),
					...(cliente && { [CABECERA_CLIENTE_TOKEN]: cliente }),
					// El multipart pone su propio Content-Type con el boundary.
					...(!multipart && { "Content-Type": "application/json" }),
				},
				body: multipart
					? cuerpo
					: cuerpo === undefined
						? undefined
						: JSON.stringify(cuerpo),
			});
			const texto = await res.text();
			if (res.ok) return texto ? sinSobre(JSON.parse(texto)) : null;
			throw new Error(mensajeDeError(res.status, texto));
		};
	}
}

/** El sobre de una nota cifrada no sirve al asistente y no debe salir hacia él (ADR 0008). */
function sinSobre(respuesta: unknown): unknown {
	const nota = comoRegistro(respuesta);
	if (!nota?.isCifrada || !("sobre" in nota)) return respuesta;
	const { sobre: _, ...resto } = nota;
	return {
		...resto,
		aviso:
			"Nota cifrada con contraseña: su contenido solo se puede leer y editar en la web.",
	};
}

type Registro = Record<string, unknown>;
const comoRegistro = (valor: unknown): Registro | undefined =>
	typeof valor === "object" && valor !== null && !Array.isArray(valor)
		? (valor as Registro)
		: undefined;

/**
 * Cliente y traza de la petición: en la spec 2026-07-28 van en `_meta` de cada una;
 * en la 2025, el cliente solo viene en `initialize` (es cuando se leen las instrucciones).
 */
function datosDe(
	cuerpo: unknown,
	cabeceraTraza?: string | null,
): { cliente?: string; traceparent?: string } {
	const params = comoRegistro(comoRegistro(cuerpo)?.params);
	const meta = comoRegistro(params?._meta);
	const info =
		comoRegistro(meta?.[CLIENT_INFO_META_KEY]) ??
		comoRegistro(params?.clientInfo);
	const traza = meta?.[TRACEPARENT_META_KEY] ?? cabeceraTraza;
	return {
		cliente: typeof info?.name === "string" ? info.name : undefined,
		// Solo una cabecera W3C válida: otro valor rompería la llamada a la API.
		traceparent: idDeTraza(traza) ? (traza as string) : undefined,
	};
}

function sanearDetalles(detalles: unknown): unknown {
	const registro = comoRegistro(detalles);
	if (!registro || !("actual" in registro)) return detalles;
	return { ...registro, actual: sinSobre(registro.actual) };
}

function mensajeDeError(status: number, texto: string): string {
	try {
		const { error, codigo, detalles, details } = JSON.parse(texto);
		const extra = detalles ?? details;
		if (error) {
			const prefijo =
				typeof codigo === "string" && codigo ? `[${codigo}] ` : "";
			const saneado = sanearDetalles(extra);
			return saneado !== undefined
				? `${prefijo}${error}: ${JSON.stringify(saneado)}`
				: `${prefijo}${String(error)}`;
		}
	} catch {
		// Sin JSON: basta con el código.
	}
	return `La API respondió ${status}`;
}
