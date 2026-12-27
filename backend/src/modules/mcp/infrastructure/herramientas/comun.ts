import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { env } from "@/core/config/env";
import { type Alcance, permiteAlcance } from "@/modules/auth";

export type MetodoApi = "GET" | "POST" | "PUT" | "DELETE";

/** `cuerpo` va como JSON salvo un `FormData`, que viaja como multipart (archivos). */
export type Api = (
	metodo: MetodoApi,
	ruta: string,
	cuerpo?: unknown,
) => Promise<unknown>;

export interface ContextoRegistroMcp {
	alcances: readonly Alcance[] | null;
	soloCliente: boolean;
}

export interface RequisitoAcceso {
	/** Rutas de la API que necesita la herramienta (todas por defecto, o alguna si `requiereAlguno`). */
	rutas?: readonly (readonly [MetodoApi, string])[];
	/** Si `true`, basta con que el token permita al menos una ruta de `rutas`. */
	requiereAlguno?: boolean;
	/** Ocultar la herramienta cuando el usuario es exclusivamente cliente de soporte (ADR 0009). */
	soloInterno?: boolean;
}

export interface Registrador {
	readonly servidor: McpServer;
	readonly api: Api;
	readonly contexto: ContextoRegistroMcp;
	puede: (acceso: RequisitoAcceso) => boolean;
	tool: <S extends z.ZodRawShape>(
		nombre: string,
		config: {
			description: string;
			inputSchema: S;
			annotations?: {
				readOnlyHint?: boolean;
				destructiveHint?: boolean;
				idempotentHint?: boolean;
			};
			_meta?: Record<string, unknown>;
		},
		acceso: RequisitoAcceso,
		handler: (
			args: z.infer<z.ZodObject<S>>,
		) => Promise<CallToolResult> | CallToolResult,
	) => void;
}

export function puedeRegistrar(
	contexto: ContextoRegistroMcp,
	acceso: RequisitoAcceso,
): boolean {
	if (acceso.soloInterno && contexto.soloCliente) return false;
	if (!contexto.alcances || !acceso.rutas?.length) return true;
	const { alcances } = contexto;
	const comprueba = ([metodo, ruta]: readonly [MetodoApi, string]) =>
		permiteAlcance(alcances, metodo, ruta);
	return acceso.requiereAlguno
		? acceso.rutas.some(comprueba)
		: acceso.rutas.every(comprueba);
}

export function crearRegistrador(
	servidor: McpServer,
	api: Api,
	contexto: ContextoRegistroMcp,
): Registrador {
	const puede = (acceso: RequisitoAcceso) => puedeRegistrar(contexto, acceso);
	return {
		servidor,
		api,
		contexto,
		puede,
		tool(nombre, config, acceso, handler) {
			if (!puede(acceso)) return;
			servidor.registerTool(
				nombre,
				{
					description: config.description,
					inputSchema: z.object(config.inputSchema),
					...(config.annotations && { annotations: config.annotations }),
					...(config._meta && { _meta: config._meta }),
				},
				(args) =>
					handler(args as z.infer<z.ZodObject<typeof config.inputSchema>>),
			);
		},
	};
}

export const id = z.number().int().positive();

export const paginacion = {
	pagina: z.number().int().positive().default(1),
	limite: z.number().int().min(1).max(100).default(20),
};

export const dia = z.iso
	.date()
	.nullable()
	.optional()
	.describe("AAAA-MM-DD; null la quita");

export const destino = {
	organizacionId: id.optional(),
	equipoId: id.optional(),
	proyectoId: id.optional(),
};

export const color = z
	.string()
	.regex(/^#[0-9a-fA-F]{6}$/)
	.nullable()
	.describe("#rrggbb; null lo quita");

/** Tarea o nota de un archivo adjunto o edición incremental: exactamente una. */
export const destinoArchivo = {
	tareaId: id.optional().describe("Tarea destino (o notaId)"),
	notaId: id.optional().describe("Nota destino (o tareaId)"),
};

export type DestinoArchivo = { recurso: "tareas" | "notas"; id: number };

export function destinoDe({
	tareaId,
	notaId,
}: {
	tareaId?: number;
	notaId?: number;
}): DestinoArchivo {
	if ((tareaId === undefined) === (notaId === undefined)) {
		throw new Error("Indica tareaId o notaId (solo uno)");
	}
	return tareaId
		? { recurso: "tareas", id: tareaId }
		: { recurso: "notas", id: notaId as number };
}

export const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
	typeof valor === "object" && valor !== null && !Array.isArray(valor);

/** Un fallo de la API se devuelve como resultado: así la IA lo lee y puede corregirlo. */
export async function resultado(
	llamada: () => Promise<unknown>,
): Promise<CallToolResult> {
	try {
		const datos = await llamada();
		return {
			content: [{ type: "text", text: JSON.stringify(datos, null, 2) }],
			// Los clientes que lo leen se ahorran parsear el texto; solo objetos (spec MCP).
			...(esObjeto(datos) && { structuredContent: datos }),
		};
	} catch (error) {
		const text = error instanceof Error ? error.message : String(error);
		return { content: [{ type: "text", text }], isError: true };
	}
}

/** Los opcionales ausentes no viajan: la API validaría `undefined` como texto. */
export const consulta = (
	valores: Record<string, string | number | undefined>,
) => {
	const parametros = new URLSearchParams();
	for (const [clave, valor] of Object.entries(valores)) {
		if (valor !== undefined) parametros.set(clave, String(valor));
	}
	return parametros.toString();
};

/** Las listas de la API llegan como array o como página (`{ datos }`). */
export function lista<T>(valor: unknown): T[] {
	if (Array.isArray(valor)) return valor;
	if (esObjeto(valor) && Array.isArray(valor.datos)) return valor.datos as T[];
	return [];
}

/** La `url` de la API pide el Bearer: al usuario le sirve la tarea o nota en la web, donde se descarga. */
export function enWeb(
	datos: unknown,
	{ recurso, id }: DestinoArchivo,
): unknown {
	const url = `${env.APP_URL}/${recurso}/${id}`;
	const enlazar = (a: unknown) => (esObjeto(a) ? { ...a, url } : a);
	return Array.isArray(datos) ? datos.map(enlazar) : enlazar(datos);
}

export const adjuntosDe = async (api: Api, destino: DestinoArchivo) =>
	enWeb(
		await api("GET", `/api/${destino.recurso}/${destino.id}/archivos`),
		destino,
	);

export const rutaTags = (organizacionId?: number) =>
	`${organizacionId ? `/api/organizaciones/${organizacionId}` : "/api"}/tags`;

/** Omite `contenido` de una tarea para reducir consumo de tokens en listados. */
export function compactarTarea(tarea: unknown): unknown {
	if (!esObjeto(tarea)) return tarea;
	const { contenido: _, ...resto } = tarea;
	return resto;
}

export function compactarPaginaTareas(respuesta: unknown): unknown {
	if (!esObjeto(respuesta) || !Array.isArray(respuesta.datos)) return respuesta;
	return { ...respuesta, datos: respuesta.datos.map(compactarTarea) };
}

/** Aplica adiciones y eliminaciones sobre una lista de IDs sin perder elementos existentes ni duplicar. */
export function aplicarCambiosLista(
	actuales: readonly number[],
	agregar?: readonly number[],
	quitar?: readonly number[],
): number[] {
	const aQuitar = new Set(quitar ?? []);
	const salida = actuales.filter((item) => !aQuitar.has(item));
	const presentes = new Set(salida);
	for (const item of agregar ?? []) {
		if (!aQuitar.has(item) && !presentes.has(item)) {
			salida.push(item);
			presentes.add(item);
		}
	}
	return salida;
}
