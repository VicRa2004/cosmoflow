import { beforeAll, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { env } from "@/core/config/env";
import { prisma } from "@/core/config/prisma";
import { app } from "@/core/shared/infrastructure/http/server";
import { PrismaTokenPersonalRepository } from "@/modules/auth/infrastructure/repository/PrismaTokenPersonalRepository";
import {
	api,
	crearUsuario,
	despacharEventos,
	login,
	vaciarUsuarios,
} from "@/test/e2e";

const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "v".repeat(43);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

type ResultadoRpc = {
	tools: { name: string; _meta?: { ui?: { resourceUri?: string } } }[];
	supportedVersions: string[];
	instructions?: string;
	resultType: string;
	_meta: Record<string, { name: string }>;
	isError?: boolean;
	content: { text: string }[];
	structuredContent?: unknown;
	prompts: { name: string }[];
	messages: { content: { text: string } }[];
	contents: { uri: string; text: string; mimeType?: string }[];
};

let siguienteId = 0;

const VERSION = "2026-07-28";
const META = {
	"io.modelcontextprotocol/protocolVersion": VERSION,
	"io.modelcontextprotocol/clientInfo": { name: "e2e", version: "1.0.0" },
	"io.modelcontextprotocol/clientCapabilities": {},
};

/** Petición de la spec 2026-07-28: sin `initialize`, versión y cliente en cada una. */
const postMcp = (
	token: string | undefined,
	method: string,
	params: { name?: string; uri?: string } = {},
) =>
	app.request("/mcp", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			"MCP-Protocol-Version": VERSION,
			"Mcp-Method": method,
			...((params.name ?? params.uri)
				? { "Mcp-Name": params.name ?? params.uri }
				: {}),
			...(token ? { Authorization: `Bearer ${token}` } : {}),
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: ++siguienteId,
			method,
			params: { ...params, _meta: META },
		}),
	});

const rpc = async (
	token: string,
	method: string,
	params: { name?: string; uri?: string; arguments?: unknown } = {},
) => {
	const res = await postMcp(token, method, params);
	expect(res.status).toBe(200);
	return ((await res.json()) as { result: ResultadoRpc }).result;
};

const herramienta = async (token: string, name: string, args = {}) => {
	const { content, isError } = await rpc(token, "tools/call", {
		name,
		arguments: args,
	});
	return { texto: content[0]?.text ?? "", isError: isError ?? false };
};

const datos = async (token: string, name: string, args = {}) => {
	const { texto, isError } = await herramienta(token, name, args);
	expect(isError).toBe(false);
	return JSON.parse(texto);
};

const registrarCliente = async () => {
	const res = await api("/api/oauth/registro", {
		method: "POST",
		body: { client_name: "Claude", redirect_uris: [CALLBACK] },
	});
	expect(res.status).toBe(201);
	return ((await res.json()) as { client_id: string }).client_id;
};

const autorizar = async (sesion: string, clientId: string) => {
	const res = await api("/api/oauth/conexion", {
		method: "POST",
		token: sesion,
		body: {
			clientId,
			redirectUri: CALLBACK,
			codeChallenge: CHALLENGE,
			state: "estado-1",
		},
	});
	expect(res.status).toBe(200);
	const { redirectUri } = (await res.json()) as { redirectUri: string };
	return new URL(redirectUri);
};

const canjear = (campos: Record<string, string>) =>
	app.request("/api/oauth/token", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "authorization_code",
			redirect_uri: CALLBACK,
			code_verifier: VERIFIER,
			...campos,
		}),
	});

interface RespuestaToken {
	access_token: string;
	refresh_token: string;
	expires_in: number;
	token_type: string;
}

const renovar = (campos: Record<string, string>) =>
	app.request("/api/oauth/token", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({ grant_type: "refresh_token", ...campos }),
	});

describe("Conector MCP (e2e)", () => {
	let sesion: string;
	let sesionZoe: string;
	let token: string;
	let tareaAjena: number;

	const conectar = async (deSesion = sesion) => {
		const clientId = await registrarCliente();
		const code = (await autorizar(deSesion, clientId)).searchParams.get(
			"code",
		) as string;
		const res = await canjear({ code, client_id: clientId });
		expect(res.status).toBe(200);
		return { clientId, ...((await res.json()) as RespuestaToken) };
	};

	beforeAll(async () => {
		await vaciarUsuarios();
		await crearUsuario("ana-mcp@x.com", "USUARIO");
		await crearUsuario("zoe-mcp@x.com", "USUARIO");
		sesion = await login("ana-mcp@x.com");
		sesionZoe = await login("zoe-mcp@x.com");
		const res = await api("/api/tareas", {
			method: "POST",
			token: sesionZoe,
			body: { titulo: "De Zoe" },
		});
		tareaAjena = ((await res.json()) as { id: number }).id;
		token = (await conectar()).access_token;
	}, 30_000);

	describe("descubrimiento", () => {
		it("sin token debería responder 401 con la pista de OAuth", async () => {
			const res = await postMcp(undefined, "tools/list");

			expect(res.status).toBe(401);
			expect(res.headers.get("WWW-Authenticate")).toBe(
				`Bearer resource_metadata="${env.APP_URL}/.well-known/oauth-protected-resource"`,
			);
		});

		it.each([
			"/.well-known/oauth-protected-resource",
			"/.well-known/oauth-protected-resource/mcp",
		])("%s debería apuntar al servidor de autorización", async (ruta) => {
			expect(await (await app.request(ruta)).json()).toMatchObject({
				resource: `${env.APP_URL}/mcp`,
				authorization_servers: [env.APP_URL],
			});
		});

		it("debería anunciar PKCE S256, registro y clientes públicos", async () => {
			const res = await app.request("/.well-known/oauth-authorization-server");

			expect(await res.json()).toMatchObject({
				issuer: env.APP_URL,
				authorization_endpoint: `${env.APP_URL}/autorizar-conexion`,
				token_endpoint: `${env.APP_URL}/api/oauth/token`,
				registration_endpoint: `${env.APP_URL}/api/oauth/registro`,
				code_challenge_methods_supported: ["S256"],
				token_endpoint_auth_methods_supported: ["none"],
				authorization_response_iss_parameter_supported: true,
			});
		});

		it.each([
			"/.well-known/oauth-authorization-server",
			"/api/oauth/token",
			"/mcp",
		])("%s debería admitir CORS de cualquier origen", async (ruta) => {
			const res = await app.request(ruta, {
				method: "OPTIONS",
				headers: {
					Origin: "http://localhost:6274",
					"Access-Control-Request-Method": "POST",
				},
			});

			expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
				"http://localhost:6274",
			);
		});

		it("la API de la web no debería abrir CORS a otros orígenes", async () => {
			const res = await app.request("/api/tareas", {
				headers: { Origin: "https://evil.com" },
			});

			expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
		});

		it("el 401 debería exponer WWW-Authenticate a los clientes web", async () => {
			const res = await app.request("/mcp", {
				method: "POST",
				headers: { Origin: "http://localhost:6274" },
			});

			expect(res.headers.get("Access-Control-Expose-Headers")).toContain(
				"WWW-Authenticate",
			);
		});
	});

	describe("OAuth", () => {
		it("debería devolver el code y el state al callback de Claude", async () => {
			const url = await autorizar(sesion, await registrarCliente());

			expect(`${url.origin}${url.pathname}`).toBe(CALLBACK);
			expect(url.searchParams.get("state")).toBe("estado-1");
			expect(url.searchParams.get("iss")).toBe(env.APP_URL);
			expect(url.searchParams.get("code")).toMatch(/^[a-f0-9]{64}$/);
		});

		it("el token debería aparecer en el perfil como una conexión revocable", async () => {
			const lista = (await (
				await api("/api/tokens-personales", { token: sesion })
			).json()) as { nombre: string }[];

			expect(lista.map((t) => t.nombre)).toContain("Claude (claude.ai)");
		});

		it("debería dar un acceso de 1 h con refresh token y guardar solo sus hashes", async () => {
			const conexion = await conectar();

			expect(conexion).toMatchObject({
				token_type: "Bearer",
				expires_in: 3600,
			});
			expect(conexion.refresh_token).toStartWith("cfr_");
			const fila = await prisma.tokenPersonal.findFirstOrThrow({
				orderBy: { id: "desc" },
			});
			expect(fila.clientId).toBe(conexion.clientId);
			expect(fila.refreshHash).not.toBe(conexion.refresh_token);
			expect(fila.expiraEn?.getTime()).toBeGreaterThan(Date.now());
		});

		it("renovar debería rotar: lo anterior deja de valer y lo nuevo funciona", async () => {
			const conexion = await conectar();

			const res = await renovar({
				refresh_token: conexion.refresh_token,
				client_id: conexion.clientId,
			});
			expect(res.status).toBe(200);
			expect(res.headers.get("Cache-Control")).toBe("no-store");
			const nueva = (await res.json()) as RespuestaToken;

			expect((await postMcp(nueva.access_token, "tools/list")).status).toBe(
				200,
			);
			expect((await postMcp(conexion.access_token, "tools/list")).status).toBe(
				401,
			);
			const reuso = await renovar({
				refresh_token: conexion.refresh_token,
				client_id: conexion.clientId,
			});
			expect(await reuso.json()).toMatchObject({ error: "invalid_grant" });
			// Sigue siendo la misma conexión del perfil, no una nueva.
			const lista = (await (
				await api("/api/tokens-personales", { token: sesion })
			).json()) as { id: number }[];
			expect(new Set(lista.map((t) => t.id)).size).toBe(lista.length);
		});

		it("renovar debería exigir el mismo client_id y una conexión viva", async () => {
			const conexion = await conectar();

			const otroCliente = await renovar({
				refresh_token: conexion.refresh_token,
				client_id: "otro",
			});
			expect(await otroCliente.json()).toMatchObject({
				error: "invalid_grant",
			});

			const [ultima] = (await (
				await api("/api/tokens-personales", { token: sesion })
			).json()) as { id: number }[];
			await api(`/api/tokens-personales/${ultima.id}`, {
				method: "DELETE",
				token: sesion,
			});
			const revocada = await renovar({
				refresh_token: conexion.refresh_token,
				client_id: conexion.clientId,
			});
			expect(await revocada.json()).toMatchObject({ error: "invalid_grant" });
		});

		it("un acceso caducado debería dar 401 con la pista de OAuth", async () => {
			const conexion = await conectar();
			await prisma.tokenPersonal.updateMany({
				where: { clientId: conexion.clientId },
				data: { expiraEn: new Date(Date.now() - 1000) },
			});

			const res = await postMcp(conexion.access_token, "tools/list");

			expect(res.status).toBe(401);
			expect(res.headers.get("WWW-Authenticate")).toContain(
				"resource_metadata",
			);
		});

		it("debería revocar solas las conexiones sin uso, no los tokens creados a mano", async () => {
			const conexion = await conectar();
			const manual = (await (
				await api("/api/tokens-personales", {
					method: "POST",
					token: sesion,
					body: { nombre: "Script" },
				})
			).json()) as { token: string };
			const hace100Dias = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
			await prisma.tokenPersonal.updateMany({
				where: {
					OR: [{ clientId: conexion.clientId }, { nombre: "Script" }],
				},
				data: { ultimoUsoEn: hace100Dias, createdAt: hace100Dias },
			});

			await new PrismaTokenPersonalRepository().revocarConexionesSinUso(
				new Date(Date.now() - 90 * 24 * 60 * 60 * 1000),
			);

			expect((await postMcp(conexion.access_token, "tools/list")).status).toBe(
				401,
			);
			expect((await postMcp(manual.token, "tools/list")).status).toBe(200);
		});

		it("debería guardar solo el hash del código", async () => {
			const code = (
				await autorizar(sesion, await registrarCliente())
			).searchParams.get("code") as string;

			const filas = await prisma.codigoOAuth.findMany();
			expect(filas.some((f) => f.codigoHash === code)).toBe(false);
		});

		it.each([
			"https://evil.com/cb",
			"http://claude.ai/api/mcp/auth_callback",
			"javascript:alert(1)",
		])("debería rechazar el destino %s en todas las etapas", async (uri) => {
			const registro = await api("/api/oauth/registro", {
				method: "POST",
				body: { redirect_uris: [uri] },
			});
			const consulta = await api(
				`/api/oauth/conexion?redirect_uri=${encodeURIComponent(uri)}`,
				{ token: sesion },
			);
			const permiso = await api("/api/oauth/conexion", {
				method: "POST",
				token: sesion,
				body: { clientId: "x", redirectUri: uri, codeChallenge: CHALLENGE },
			});

			expect([registro.status, consulta.status, permiso.status]).toEqual([
				400, 400, 400,
			]);
		});

		it("debería exigir una sesión para dar permiso: ni anónimo ni con token", async () => {
			const cuerpo = {
				clientId: "x",
				redirectUri: CALLBACK,
				codeChallenge: CHALLENGE,
			};

			const anonimo = await api("/api/oauth/conexion", {
				method: "POST",
				body: cuerpo,
			});
			const conToken = await api("/api/oauth/conexion", {
				method: "POST",
				token,
				body: cuerpo,
			});

			expect(anonimo.status).toBe(401);
			expect(conToken.status).toBe(403);
		});

		it.each([
			["un verifier incorrecto", { code_verifier: "x".repeat(43) }],
			["otro client_id", { client_id: "otro" }],
			["otro redirect_uri", { redirect_uri: "http://localhost:1/cb" }],
		])("debería rechazar y quemar el código con %s", async (_, cambio) => {
			const clientId = await registrarCliente();
			const code = (await autorizar(sesion, clientId)).searchParams.get(
				"code",
			) as string;

			const fallo = await canjear({ code, client_id: clientId, ...cambio });
			expect(fallo.status).toBe(400);
			expect(await fallo.json()).toMatchObject({ error: "invalid_grant" });

			const reintento = await canjear({ code, client_id: clientId });
			expect(reintento.status).toBe(400);
		});

		it("el código debería servir una sola vez, también en paralelo", async () => {
			const clientId = await registrarCliente();
			const code = (await autorizar(sesion, clientId)).searchParams.get(
				"code",
			) as string;

			const respuestas = await Promise.all([
				canjear({ code, client_id: clientId }),
				canjear({ code, client_id: clientId }),
			]);

			expect(respuestas.map((r) => r.status).sort()).toEqual([200, 400]);
		});

		it("debería rechazar un código caducado", async () => {
			const clientId = await registrarCliente();
			const code = (await autorizar(sesion, clientId)).searchParams.get(
				"code",
			) as string;
			await prisma.codigoOAuth.updateMany({
				data: { expiraEn: new Date(Date.now() - 1000) },
			});

			const res = await canjear({ code, client_id: clientId });

			expect(await res.json()).toMatchObject({ error: "invalid_grant" });
		});

		it("el registro debería responder con errores de RFC 7591", async () => {
			const destino = await api("/api/oauth/registro", {
				method: "POST",
				body: { redirect_uris: ["https://evil.com/callback"] },
			});
			const incompleto = await api("/api/oauth/registro", {
				method: "POST",
				body: {},
			});

			expect(destino.status).toBe(400);
			expect(await destino.json()).toMatchObject({
				error: "invalid_redirect_uri",
			});
			expect(await incompleto.json()).toMatchObject({
				error: "invalid_client_metadata",
			});
		});

		it("debería responder con errores OAuth, sin caché", async () => {
			const tipo = await canjear({
				grant_type: "password",
				code: "x",
				client_id: "x",
			});
			const incompleto = await app.request("/api/oauth/token", {
				method: "POST",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				body: "grant_type=authorization_code",
			});

			expect(await tipo.json()).toMatchObject({
				error: "unsupported_grant_type",
			});
			expect(await incompleto.json()).toMatchObject({
				error: "invalid_request",
			});
			expect(tipo.headers.get("Cache-Control")).toBe("no-store");
		});
	});

	describe("herramientas", () => {
		it("debería seguir atendiendo a los clientes 2025 (initialize, respuesta SSE)", async () => {
			const res = await app.request("/mcp", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: ++siguienteId,
					method: "initialize",
					params: {
						protocolVersion: "2025-11-25",
						capabilities: {},
						clientInfo: { name: "ChatGPT", version: "1.0.0" },
					},
				}),
			});

			expect(res.status).toBe(200);
			const texto = await res.text();
			expect(texto).toContain('"protocolVersion":"2025-11-25"');
			expect(texto).toContain('"name":"cosmoflow"');
			// Instrucciones con el añadido propio de ChatGPT.
			expect(texto).toContain("Cosmoflow gestiona tareas");
			expect(texto).toContain("plan de ChatGPT");
		});

		it("debería anunciarse con server/discover y listar todas", async () => {
			const descubierto = await rpc(token, "server/discover");
			const { tools } = await rpc(token, "tools/list");

			expect(descubierto.supportedVersions).toContain(VERSION);
			expect(descubierto.instructions).toContain("Cosmoflow gestiona tareas");
			expect(descubierto.instructions).not.toContain("ChatGPT");
			expect(
				descubierto._meta["io.modelcontextprotocol/serverInfo"]?.name,
			).toBe("cosmoflow");
			expect(tools.map((t) => t.name).sort()).toEqual([
				"accion_lote_tareas",
				"activar_recordatorio",
				"actualizar_nota",
				"actualizar_proyecto",
				"actualizar_recordatorio",
				"actualizar_release",
				"actualizar_tag",
				"actualizar_tarea",
				"actualizar_ticket",
				"buscar_global",
				"buscar_notas",
				"comentar_tarea",
				"completar_tarea",
				"contexto_proyecto",
				"contexto_tarea",
				"convertir_ticket_a_tarea",
				"crear_carpeta",
				"crear_equipo",
				"crear_nota",
				"crear_proyecto",
				"crear_recordatorio",
				"crear_release",
				"crear_tag",
				"crear_tarea",
				"desvincular_tarea_ticket",
				"editar_comentario",
				"editar_contenido",
				"eliminar_artefacto_release",
				"eliminar_nota",
				"eliminar_recordatorio",
				"eliminar_release",
				"eliminar_tag",
				"eliminar_tarea",
				"enlace_para_adjuntar",
				"enlace_para_subir_artefacto",
				"enlaces_entrantes_nota",
				"listar_adjuntos",
				"listar_carpetas",
				"listar_comentarios",
				"listar_equipos",
				"listar_indice_notas",
				"listar_miembros",
				"listar_notificaciones",
				"listar_organizaciones",
				"listar_pendientes",
				"listar_plantillas",
				"listar_proyectos",
				"listar_recordatorios",
				"listar_releases",
				"listar_tags",
				"listar_tareas",
				"listar_tareas_por_fechas",
				"listar_tickets",
				"listar_versiones_nota",
				"marcar_notificaciones_leidas",
				"marcar_subtarea",
				"mostrar_nota",
				"mostrar_pendientes",
				"mostrar_tarea",
				"mover_tarea",
				"obtener_actividad",
				"obtener_estadisticas_tareas",
				"obtener_metricas",
				"obtener_nota",
				"obtener_release",
				"obtener_tarea",
				"obtener_ticket",
				"obtener_version_nota",
				"pausar_recordatorio",
				"responder_ticket",
				"restaurar_nota",
				"restaurar_tarea",
				"subir_adjunto",
				"subir_artefacto_release",
				"vincular_tarea_ticket",
			]);
		});

		it("debería listar las plantillas personales", async () => {
			await api("/api/plantillas", {
				method: "POST",
				token,
				body: { nombre: "Release", titulo: "Publicar" },
			});
			const plantillas = await datos(token, "listar_plantillas");
			expect(plantillas).toMatchObject([
				{ nombre: "Release", titulo: "Publicar" },
			]);
		});

		it("debería crear, listar y completar una tarea", async () => {
			const tarea = await datos(token, "crear_tarea", {
				titulo: "Desde MCP",
				prioridad: "alta",
				fechaVencimiento: "2030-01-15",
			});
			expect(tarea).toMatchObject({
				titulo: "Desde MCP",
				prioridad: "alta",
				fechaVencimiento: "2030-01-15",
			});

			const antes = await datos(token, "listar_pendientes");
			expect(antes.datos.map((t: { id: number }) => t.id)).toEqual([tarea.id]);

			await datos(token, "completar_tarea", { id: tarea.id });

			const despues = await datos(token, "listar_pendientes");
			expect(despues.datos).toEqual([]);
		});

		it("debería editar una tarea personal, moverla a un proyecto y asignarla", async () => {
			const org = (await (
				await api("/api/organizaciones", {
					method: "POST",
					token: sesion,
					body: { nombre: "Granja", color: "#6366f1" },
				})
			).json()) as { id: number };
			const [yo] = await datos(token, "listar_miembros", {
				organizacionId: org.id,
			});
			await api(`/api/organizaciones/${org.id}/proyectos`, {
				method: "POST",
				token: sesion,
				body: { nombre: "Ganadero", integranteIds: [yo.usuarioId] },
			});
			const [proyecto] = await datos(token, "listar_proyectos", {
				organizacionId: org.id,
			});
			const tarea = await datos(token, "crear_tarea", { titulo: "Vacunas" });

			const editada = await datos(token, "actualizar_tarea", {
				id: tarea.id,
				titulo: "Vacunar terneros",
				contenido: "- [ ] Lote 1",
				estado: "en_progreso",
				prioridad: "alta",
				fechaInicio: "2030-01-01",
				fechaVencimiento: "2030-01-10",
				color: "#f59e0b",
			});
			const movida = await datos(token, "mover_tarea", {
				id: tarea.id,
				proyectoId: proyecto.id,
			});
			const asignada = await datos(token, "actualizar_tarea", {
				id: tarea.id,
				responsableIds: [yo.usuarioId],
				fechaInicio: null,
			});
			const lista = await datos(token, "listar_tareas", {
				proyectoId: proyecto.id,
			});

			expect(editada).toMatchObject({
				titulo: "Vacunar terneros",
				contenido: "- [ ] Lote 1",
				estado: "en_progreso",
				prioridad: "alta",
				fechaVencimiento: "2030-01-10",
				color: "#f59e0b",
			});
			expect(movida.proyectoId).toBe(proyecto.id);
			expect(asignada).toMatchObject({
				responsableIds: [yo.usuarioId],
				fechaInicio: null,
			});
			expect(lista.datos.map((t: { id: number }) => t.id)).toEqual([tarea.id]);
			expect(await datos(token, "obtener_tarea", { id: tarea.id })).toEqual({
				...asignada,
				adjuntos: [],
			});
			const ficha = await datos(token, "mostrar_tarea", { id: tarea.id });
			expect(ficha).toMatchObject(asignada);
			expect(ficha.detalles).toMatchObject({
				lugar: ["Granja", "Ganadero"],
				responsables: [{ nombre: yo.nombre }],
				url: expect.stringMatching(new RegExp(`/tareas/${tarea.id}$`)),
			});
		});

		it("debería comentar una tarea y leer sus comentarios", async () => {
			const tarea = await datos(token, "crear_tarea", { titulo: "Comentable" });

			const comentario = await datos(token, "comentar_tarea", {
				id: tarea.id,
				contenido: "Hecho desde Claude",
			});
			const { datos: lista } = await datos(token, "listar_comentarios", {
				id: tarea.id,
			});

			expect(comentario).toMatchObject({
				tareaId: tarea.id,
				contenido: "Hecho desde Claude",
			});
			expect(lista.map((c: { id: number }) => c.id)).toEqual([comentario.id]);
		});

		it("debería adjuntar un archivo a una tarea y verlo en ella", async () => {
			const tarea = await datos(token, "crear_tarea", { titulo: "Migración" });

			const sql = await datos(token, "subir_adjunto", {
				tareaId: tarea.id,
				nombre: "itvhback_vacio.sql",
				texto: "CREATE TABLE t (id int);",
			});
			const pdf = await datos(token, "subir_adjunto", {
				tareaId: tarea.id,
				nombre: "informe.pdf",
				contenidoBase64: Buffer.from("%PDF-1.7").toString("base64"),
			});
			const falso = await herramienta(token, "subir_adjunto", {
				tareaId: tarea.id,
				nombre: "virus.pdf",
				texto: "MZ",
			});
			const sinDestino = await herramienta(token, "listar_adjuntos", {});

			expect(sql).toMatchObject({
				nombre: "itvhback_vacio.sql",
				bytes: 24,
				url: `${env.APP_URL}/tareas/${tarea.id}`,
			});
			expect(pdf.tipo).toBe("application/pdf");
			expect(falso.isError).toBe(true);
			expect(sinDestino.isError).toBe(true);
			const { adjuntos } = await datos(token, "obtener_tarea", {
				id: tarea.id,
			});
			expect(adjuntos.map((a: { id: number }) => a.id)).toEqual([
				pdf.id,
				sql.id,
			]);
		});

		it("debería dar el enlace web para que el usuario adjunte un archivo grande", async () => {
			const tarea = await datos(token, "crear_tarea", { titulo: "Vídeo" });

			const enlace = await datos(token, "enlace_para_adjuntar", {
				tareaId: tarea.id,
			});
			const ajena = await herramienta(token, "enlace_para_adjuntar", {
				tareaId: 999_999,
			});

			expect(enlace).toMatchObject({
				url: `${env.APP_URL}/tareas/${tarea.id}`,
				maxMb: env.ADJUNTO_MAX_MB,
			});
			expect(ajena.isError).toBe(true);
		});

		it("debería crear y buscar notas", async () => {
			await datos(token, "crear_nota", {
				titulo: "Viaje a Lisboa",
				contenido: "Tranvía",
			});
			await datos(token, "crear_nota", { titulo: "Compras" });

			const { datos: halladas } = await datos(token, "buscar_notas", {
				busqueda: "Lisboa",
			});

			expect(halladas.map((n: { titulo: string }) => n.titulo)).toEqual([
				"Viaje a Lisboa",
			]);
		});

		it("de una nota cifrada avisa sin mandar el sobre, y no deja pisarla", async () => {
			const b64 = (n: number) => Buffer.alloc(n, 1).toString("base64");
			const { id } = await datos(token, "crear_nota", { titulo: "Cifrada" });
			const res = await api(`/api/notas/${id}`, {
				method: "PUT",
				token,
				body: {
					sobre: {
						v: 1,
						alg: "A256GCM",
						kdf: { alg: "argon2id", m: 65536, t: 3, p: 1, salt: b64(16) },
						nonce: b64(12),
						datos: b64(32),
					},
				},
			});
			expect(res.status).toBe(200);

			const leida = await datos(token, "obtener_nota", { id });
			const pisada = await herramienta(token, "actualizar_nota", {
				id,
				contenido: "encima",
			});
			const anexada = await herramienta(token, "editar_contenido", {
				notaId: id,
				modo: "anexar",
				texto: "encima",
			});

			expect(leida).toMatchObject({ isCifrada: true, contenido: "" });
			expect(leida.aviso).toContain("cifrada");
			expect(leida).not.toHaveProperty("sobre");
			expect(pisada.isError).toBe(true);
			expect(pisada.texto).toContain("cifrada");
			expect(anexada.isError).toBe(true);
			expect(anexada.texto).toContain("cifrada");
		});

		it("debería organizar, editar, borrar y restaurar notas", async () => {
			const carpeta = await datos(token, "crear_carpeta", { nombre: "Viajes" });
			const nota = await datos(token, "crear_nota", {
				titulo: "Oporto",
				carpetaId: carpeta.id,
			});

			const editada = await datos(token, "actualizar_nota", {
				id: nota.id,
				contenido: "Puente de hierro",
				isFijada: true,
			});
			await datos(token, "eliminar_nota", { id: nota.id });
			const borrada = await herramienta(token, "obtener_nota", { id: nota.id });
			await datos(token, "restaurar_nota", { id: nota.id });

			expect(await datos(token, "listar_carpetas")).toMatchObject([
				{ id: carpeta.id, nombre: "Viajes" },
			]);
			expect(editada).toMatchObject({
				titulo: "Oporto",
				contenido: "Puente de hierro",
				isFijada: true,
				carpetaId: carpeta.id,
			});
			expect(borrada.isError).toBe(true);
			expect(await datos(token, "obtener_nota", { id: nota.id })).toMatchObject(
				{ id: nota.id },
			);
		});

		it("debería mandar una tarea a la papelera y restaurarla", async () => {
			const tarea = await datos(token, "crear_tarea", { titulo: "Borrable" });

			await datos(token, "eliminar_tarea", { id: tarea.id });
			const borrada = await herramienta(token, "obtener_tarea", {
				id: tarea.id,
			});
			await datos(token, "restaurar_tarea", { id: tarea.id });

			expect(borrada.isError).toBe(true);
			expect(
				await datos(token, "obtener_tarea", { id: tarea.id }),
			).toMatchObject({ titulo: "Borrable" });
		});

		it("debería listar y marcar como leídas las notificaciones", async () => {
			const { datos: avisos } = await datos(token, "listar_notificaciones", {
				soloNoLeidas: true,
			});
			await datos(token, "marcar_notificaciones_leidas");

			expect(Array.isArray(avisos)).toBe(true);
		});

		it("debería crear proyectos y tags en una organización", async () => {
			const org = (await (
				await api("/api/organizaciones", {
					method: "POST",
					token: sesion,
					body: { nombre: "Taller", color: "#6366f1" },
				})
			).json()) as { id: number };
			const [yo] = await datos(token, "listar_miembros", {
				organizacionId: org.id,
			});

			const proyecto = await datos(token, "crear_proyecto", {
				organizacionId: org.id,
				nombre: "Motores",
				integranteIds: [yo.usuarioId],
			});
			const tag = await datos(token, "crear_tag", {
				organizacionId: org.id,
				nombre: "urgente",
			});
			const personal = await datos(token, "crear_tag", { nombre: "casa" });

			expect(proyecto).toMatchObject({ nombre: "Motores" });
			expect(tag).toMatchObject({ nombre: "urgente" });
			expect(personal).toMatchObject({ nombre: "casa" });

			expect(
				await datos(token, "actualizar_proyecto", {
					organizacionId: org.id,
					id: proyecto.id,
					estado: "en_pausa",
				}),
			).toMatchObject({ nombre: "Motores", estado: "en_pausa" });
			expect(
				await datos(token, "actualizar_tag", {
					organizacionId: org.id,
					id: tag.id,
					nombre: "muy urgente",
				}),
			).toMatchObject({ nombre: "muy urgente" });
			expect(
				await datos(token, "actualizar_tag", { id: personal.id, color: null }),
			).toMatchObject({ nombre: "casa", color: null });

			await datos(token, "eliminar_tag", { id: personal.id });
			const tags = await datos(token, "listar_tags");
			expect(tags.datos.map((t: { id: number }) => t.id)).not.toContain(
				personal.id,
			);
		});

		it("debería marcar una subtarea suelta y filtrar por fechas", async () => {
			const tarea = await datos(token, "crear_tarea", {
				titulo: "Con checklist",
				fechaVencimiento: "2031-03-10",
				subtareas: [{ titulo: "Uno" }, { titulo: "Dos" }],
			});
			const [uno, dos] = tarea.subtareas;

			const marcada = await datos(token, "marcar_subtarea", {
				id: tarea.id,
				subtareaId: dos.id,
				completada: true,
			});
			expect(marcada.subtareas).toEqual([uno, { ...dos, completada: true }]);
			expect(
				(
					await herramienta(token, "marcar_subtarea", {
						id: tarea.id,
						subtareaId: 999_999,
						completada: true,
					})
				).isError,
			).toBe(true);

			const enRango = await datos(token, "listar_tareas_por_fechas", {
				desde: "2031-03-01",
				hasta: "2031-03-31",
			});
			expect(enRango.map((t: { id: number }) => t.id)).toEqual([tarea.id]);
			expect(
				await datos(token, "listar_tareas_por_fechas", {
					desde: "2031-04-01",
					hasta: "2031-04-30",
				}),
			).toEqual([]);
		});

		it("debería devolver structuredContent con los objetos", async () => {
			const { structuredContent } = await rpc(token, "tools/call", {
				name: "listar_pendientes",
				arguments: {},
			});
			expect(structuredContent).toMatchObject({ pagina: 1 });
		});

		it("debería enlazar las tools de vista con su HTML de MCP Apps", async () => {
			const { tools } = await rpc(token, "tools/list");
			const vistas = Object.fromEntries(
				tools.map((t) => [t.name, t._meta?.ui?.resourceUri]),
			);
			expect(vistas.mostrar_pendientes).toBe("ui://cosmoflow/pendientes");
			expect(vistas.mostrar_tarea).toBe("ui://cosmoflow/tarea");
			expect(vistas.mostrar_nota).toBe("ui://cosmoflow/nota");
			expect(vistas.obtener_tarea).toBeUndefined();

			for (const vista of ["pendientes", "tarea", "nota"]) {
				const uri = `ui://cosmoflow/${vista}`;
				const { contents } = await rpc(token, "resources/read", { uri });
				expect(contents[0]?.mimeType).toBe("text/html;profile=mcp-app");
				expect(contents[0]?.text).toStartWith("<!doctype html>");
				// Sin red: el CSP por defecto del host no deja cargar nada externo.
				expect(contents[0]?.text).not.toMatch(/(src|href)=["']https?:/);
			}
		});

		it("las tools de vista deberían devolver los datos que pinta la vista", async () => {
			const tag = await datos(token, "crear_tag", { nombre: "Ficha" });
			const tarea = await datos(token, "crear_tarea", {
				titulo: "Para la tarjeta",
				subtareas: [{ titulo: "Paso" }],
				tagIds: [tag.id],
			});
			const nota = await datos(token, "crear_nota", {
				titulo: "Para la ficha",
				contenido: "Hola",
			});

			expect(
				await datos(token, "mostrar_tarea", { id: tarea.id }),
			).toMatchObject({
				id: tarea.id,
				subtareas: [{ titulo: "Paso", completada: false }],
				detalles: { lugar: ["Personal"], responsables: [], tags: ["Ficha"] },
			});
			expect(await datos(token, "mostrar_nota", { id: nota.id })).toMatchObject(
				{
					id: nota.id,
					contenido: "Hola",
					detalles: { lugar: ["Personal"], tags: [] },
				},
			);
			// De 10 en 10, aunque haya más.
			for (let i = 0; i < 10; i++) {
				await datos(token, "crear_tarea", { titulo: `Relleno ${i}` });
			}
			const primera = await datos(token, "mostrar_pendientes");
			expect(primera.datos).toHaveLength(10);
			expect(primera.totalPaginas).toBeGreaterThan(1);
			expect(
				(await datos(token, "mostrar_pendientes", { pagina: 2 })).pagina,
			).toBe(2);
		});

		it("debería servir las skills (SEP-2640)", async () => {
			const descubierto = await rpc(token, "server/discover");
			expect(JSON.stringify(descubierto)).toContain(
				"io.modelcontextprotocol/skills",
			);
			const { skills } = (await rpc(token, "skills/list")) as unknown as {
				skills: { frontmatter: { name: string }; uri: string }[];
			};
			expect(skills.map((s) => s.frontmatter.name).sort()).toEqual([
				"planear-semana",
				"resumen-del-dia",
				"standup-equipo",
				"trabajar-con-cosmoflow",
			]);
			const uri = "skill://cosmoflow/trabajar-con-cosmoflow/SKILL.md";
			const { contents } = await rpc(token, "resources/read", { uri });
			expect(contents[0]?.text).toContain("mostrar_pendientes");
		});

		it("debería ofrecer prompts y leer tareas y notas como recursos", async () => {
			const { prompts } = await rpc(token, "prompts/list");
			expect(prompts.map((p) => p.name).sort()).toEqual([
				"planear_semana",
				"resumen_del_dia",
				"standup_equipo",
			]);
			const { messages } = await rpc(token, "prompts/get", {
				name: "standup_equipo",
				arguments: { equipo: "Motores" },
			});
			expect(messages[0]?.content.text).toContain("«Motores»");

			const tarea = await datos(token, "crear_tarea", { titulo: "Recurso" });
			const uri = `cosmoflow://tarea/${tarea.id}`;
			const { contents } = await rpc(token, "resources/read", { uri });
			expect(contents[0]?.uri).toBe(uri);
			expect(JSON.parse(contents[0]?.text ?? "")).toMatchObject({
				id: tarea.id,
				titulo: "Recurso",
			});
		});

		it("debería crear, listar, editar, pausar, activar y eliminar recordatorios por MCP", async () => {
			const manana = new Date(Date.now() + 2 * 86_400_000)
				.toISOString()
				.slice(0, 10);
			const creado = await datos(token, "crear_recordatorio", {
				titulo: "Pago anual MCP",
				fechaInicio: manana,
				horaLocal: "09:30",
				zonaHoraria: "UTC",
				tipoRepeticion: "anual",
			});
			expect(creado).toMatchObject({
				titulo: "Pago anual MCP",
				estado: "activo",
				tipoRepeticion: "anual",
			});

			const listado = await datos(token, "listar_recordatorios", {});
			expect(
				listado.datos.some((r: { id: number }) => r.id === creado.id),
			).toBe(true);

			const editado = await datos(token, "actualizar_recordatorio", {
				id: creado.id,
				titulo: "Pago anual editado",
			});
			expect(editado.titulo).toBe("Pago anual editado");

			const pausado = await datos(token, "pausar_recordatorio", {
				id: creado.id,
			});
			expect(pausado.estado).toBe("pausado");

			const activado = await datos(token, "activar_recordatorio", {
				id: creado.id,
			});
			expect(activado.estado).toBe("activo");

			const eliminado = await herramienta(token, "eliminar_recordatorio", {
				id: creado.id,
			});
			expect(eliminado.isError).toBe(false);
		});

		it("una conexión limitada solo debería exponer y ejecutar las herramientas permitidas por sus alcances", async () => {
			const limitado = (await conectar()).access_token;
			const [conexion] = (await (
				await api("/api/tokens-personales", { token: sesion })
			).json()) as { id: number; esConexion: boolean }[];
			const cambio = await api(
				`/api/tokens-personales/${conexion?.id}/alcances`,
				{
					method: "PUT",
					token: sesion,
					body: { alcances: ["tareas:leer"] },
				},
			);
			const autoampliar = await api(
				`/api/tokens-personales/${conexion?.id}/alcances`,
				{ method: "PUT", token: limitado, body: { alcances: null } },
			);

			const { tools } = await rpc(limitado, "tools/list");
			const nombres = tools.map((t) => t.name);
			const leer = await herramienta(limitado, "listar_pendientes");
			const crearRes = await postMcp(limitado, "tools/call", {
				name: "crear_tarea",
				arguments: { titulo: "No debería" },
			} as { name?: string });
			const notasRes = await postMcp(limitado, "tools/call", {
				name: "buscar_notas",
				arguments: {},
			} as { name?: string });

			expect(cambio.status).toBe(204);
			expect(conexion?.esConexion).toBe(true);
			expect(autoampliar.status).toBe(403);
			expect(nombres).toContain("listar_pendientes");
			expect(nombres).toContain("contexto_tarea");
			expect(nombres).not.toContain("crear_tarea");
			expect(nombres).not.toContain("buscar_notas");
			expect(nombres).not.toContain("buscar_global");
			expect(nombres).not.toContain("listar_organizaciones");
			expect(nombres).not.toContain("crear_release");
			expect(leer.isError).toBe(false);
			expect(
				((await crearRes.json()) as { error?: { code: number } }).error?.code,
			).toBe(-32602);
			expect(
				((await notasRes.json()) as { error?: { code: number } }).error?.code,
			).toBe(-32602);
		});

		it("un usuario solo cliente de soporte no debería ver herramientas internas en tools/list", async () => {
			await crearUsuario("cliente-mcp@x.com", "USUARIO");
			const sesionCliente = await login("cliente-mcp@x.com");
			const org = (await (
				await api("/api/organizaciones", {
					method: "POST",
					token: sesion,
					body: { nombre: "Soporte MCP", color: "#6366f1" },
				})
			).json()) as { id: number };
			const clienteDb = await prisma.usuario.findUniqueOrThrow({
				where: { email: "cliente-mcp@x.com" },
			});
			await prisma.miembroOrganizacion.create({
				data: {
					organizacionId: org.id,
					usuarioId: clienteDb.id,
					tipo: "cliente",
					isAdmin: false,
				},
			});

			const tokenCliente = (await conectar(sesionCliente)).access_token;
			const { tools } = await rpc(tokenCliente, "tools/list");
			const nombres = tools.map((t) => t.name);

			expect(nombres).not.toContain("listar_organizaciones");
			expect(nombres).not.toContain("listar_proyectos");
			expect(nombres).not.toContain("contexto_proyecto");
			expect(nombres).not.toContain("listar_releases");
			expect(nombres).not.toContain("crear_release");
			expect(nombres).not.toContain("actualizar_ticket");
			expect(nombres).not.toContain("convertir_ticket_a_tarea");
			expect(nombres).not.toContain("obtener_estadisticas_tareas");
			expect(nombres).toContain("listar_pendientes");
			expect(nombres).toContain("responder_ticket");
		});

		it("debería usar modo compacto por defecto en listados, permitir cambios aditivos y editar contenido incrementalmente", async () => {
			const tag1 = await datos(token, "crear_tag", { nombre: "mcp-t1" });
			const tag2 = await datos(token, "crear_tag", { nombre: "mcp-t2" });
			const tarea = await datos(token, "crear_tarea", {
				titulo: "Compacta e incremental",
				contenido: "Línea inicial",
				tagIds: [tag1.id],
			});

			const compacta = await datos(token, "listar_tareas", {
				busqueda: "Compacta e incremental",
			});
			expect(compacta.datos[0]).not.toHaveProperty("contenido");

			const completa = await datos(token, "listar_tareas", {
				busqueda: "Compacta e incremental",
				incluirContenido: true,
			});
			expect(completa.datos[0].contenido).toBe("Línea inicial");

			const pendientesCompactos = await datos(token, "listar_pendientes");
			const encontrada = pendientesCompactos.datos.find(
				(t: { id: number }) => t.id === tarea.id,
			);
			expect(encontrada).toBeDefined();
			expect(encontrada).not.toHaveProperty("contenido");

			const conTag2 = await datos(token, "actualizar_tarea", {
				id: tarea.id,
				agregarTagIds: [tag2.id],
			});
			expect(conTag2.tagIds.sort()).toEqual([tag1.id, tag2.id].sort());

			const sinTag1 = await datos(token, "actualizar_tarea", {
				id: tarea.id,
				quitarTagIds: [tag1.id],
			});
			expect(sinTag1.tagIds).toEqual([tag2.id]);

			const mezcla = await herramienta(token, "actualizar_tarea", {
				id: tarea.id,
				tagIds: [tag1.id],
				agregarTagIds: [tag2.id],
			});
			expect(mezcla.isError).toBe(true);

			const anexada = await datos(token, "editar_contenido", {
				tareaId: tarea.id,
				modo: "anexar",
				encabezado: "## Detalles",
				texto: "Paso 1",
			});
			expect(anexada.contenido).toBe("Línea inicial\n\n## Detalles\n\nPaso 1");

			const reemplazada = await datos(token, "editar_contenido", {
				tareaId: tarea.id,
				modo: "reemplazar",
				buscar: "Paso 1",
				reemplazarCon: "Paso 1 listo",
			});
			expect(reemplazada.contenido).toContain("Paso 1 listo");

			const noHallado = await herramienta(token, "editar_contenido", {
				tareaId: tarea.id,
				modo: "reemplazar",
				buscar: "inexistente",
				reemplazarCon: "x",
			});
			expect(noHallado.isError).toBe(true);
		});

		it("debería buscar notas de proyecto, listar índice, backlinks, versiones, hilos y contexto completo", async () => {
			const org = (await (
				await api("/api/organizaciones", {
					method: "POST",
					token: sesion,
					body: { nombre: "Estudio MCP", color: "#6366f1" },
				})
			).json()) as { id: number };
			const [yo] = await datos(token, "listar_miembros", {
				organizacionId: org.id,
			});
			const proyecto = await datos(token, "crear_proyecto", {
				organizacionId: org.id,
				nombre: "Núcleo",
				integranteIds: [yo.usuarioId],
			});
			const carpeta = await datos(token, "crear_carpeta", {
				nombre: "Specs",
				proyectoId: proyecto.id,
			});
			const tagOrg = await datos(token, "crear_tag", {
				organizacionId: org.id,
				nombre: "arquitectura",
			});
			const notaBase = await datos(token, "crear_nota", {
				titulo: "ADR Base",
				contenido: "Versión inicial",
				proyectoId: proyecto.id,
				carpetaId: carpeta.id,
				tagIds: [tagOrg.id],
			});
			await datos(token, "actualizar_nota", {
				id: notaBase.id,
				contenido: "Versión actualizada",
			});
			await datos(token, "crear_nota", {
				titulo: "Resumen",
				contenido: "Referencia a [[ADR Base]]",
				proyectoId: proyecto.id,
			});

			const halladas = await datos(token, "buscar_notas", {
				proyectoId: proyecto.id,
				carpetaId: carpeta.id,
				tagId: tagOrg.id,
			});
			expect(halladas.datos.map((n: { id: number }) => n.id)).toEqual([
				notaBase.id,
			]);

			const indice = await datos(token, "listar_indice_notas", {
				proyectoId: proyecto.id,
			});
			expect(indice).toHaveLength(2);
			expect(indice[0]).not.toHaveProperty("contenido");

			const backlinks = await datos(token, "enlaces_entrantes_nota", {
				id: notaBase.id,
			});
			expect(backlinks.map((n: { titulo: string }) => n.titulo)).toEqual([
				"Resumen",
			]);

			const versiones = await datos(token, "listar_versiones_nota", {
				id: notaBase.id,
			});
			expect(versiones.length).toBeGreaterThanOrEqual(1);
			const version = await datos(token, "obtener_version_nota", {
				id: notaBase.id,
				versionId: versiones[0].id,
			});
			expect(version.contenido).toBe("Versión inicial");

			const tarea = await datos(token, "crear_tarea", {
				titulo: "Implementar núcleo MCP",
				contenido: "Checklist técnico",
				proyectoId: proyecto.id,
			});
			const padre = await datos(token, "comentar_tarea", {
				id: tarea.id,
				contenido: "Comentario raíz",
			});
			const respuesta = await datos(token, "comentar_tarea", {
				id: tarea.id,
				contenido: "Respuesta en hilo",
				padreId: padre.id,
			});
			expect(respuesta.padreId).toBe(padre.id);

			const editado = await datos(token, "editar_comentario", {
				id: tarea.id,
				comentarioId: respuesta.id,
				contenido: "Respuesta corregida",
			});
			expect(editado.contenido).toBe("Respuesta corregida");

			const lote = await datos(token, "accion_lote_tareas", {
				ids: [tarea.id],
				accion: "prioridad",
				prioridad: "alta",
			});
			expect(lote).toEqual({ afectadas: 1 });

			const global = await datos(token, "buscar_global", { q: "Núcleo" });
			expect(
				global.proyectos.some((p: { id: number }) => p.id === proyecto.id),
			).toBe(true);

			const stats = await datos(token, "obtener_estadisticas_tareas", {
				proyectoId: proyecto.id,
			});
			expect(stats.total).toBe(1);

			const metricas = await datos(token, "obtener_metricas", {
				organizacionId: org.id,
			});
			expect(metricas.salud.abiertas).toBeGreaterThanOrEqual(1);

			await despacharEventos();

			const actividadTarea = await datos(token, "obtener_actividad", {
				tareaId: tarea.id,
			});
			expect(actividadTarea.datos.length).toBeGreaterThan(0);

			const actividadOrg = await datos(token, "obtener_actividad", {
				organizacionId: org.id,
			});
			expect(actividadOrg.datos.length).toBeGreaterThan(0);

			const ctxProyecto = await datos(token, "contexto_proyecto", {
				organizacionId: org.id,
				proyectoId: proyecto.id,
			});
			expect(ctxProyecto.proyecto.id).toBe(proyecto.id);
			expect(ctxProyecto.notasIndice).toHaveLength(2);
			expect(ctxProyecto.tareasActivas).toHaveLength(1);
			expect(ctxProyecto.tareasActivas[0]).not.toHaveProperty("contenido");

			const ctxTarea = await datos(token, "contexto_tarea", {
				id: tarea.id,
			});
			expect(ctxTarea.tarea.contenido).toBe("Checklist técnico");
			expect(ctxTarea.totalComentarios).toBe(2);
			expect(ctxTarea.detalles.lugar).toEqual(["Estudio MCP", "Núcleo"]);
		});

		it("debería gestionar tickets de soporte y releases con artefactos por MCP", async () => {
			const org = (await (
				await api("/api/organizaciones", {
					method: "POST",
					token: sesion,
					body: { nombre: "Ops MCP", color: "#10b981" },
				})
			).json()) as { id: number };
			const [yo] = await datos(token, "listar_miembros", {
				organizacionId: org.id,
			});
			const proyecto = await datos(token, "crear_proyecto", {
				organizacionId: org.id,
				nombre: "App Ops",
				integranteIds: [yo.usuarioId],
			});

			// Releases y artefactos
			const rel = await datos(token, "crear_release", {
				organizacionId: org.id,
				proyectoId: proyecto.id,
				version: "1.0.0",
				titulo: "Inicial",
				notas: "## Cambios",
			});
			expect(rel).toMatchObject({ version: "1.0.0", estado: "borrador" });

			const listaRel = await datos(token, "listar_releases", {
				organizacionId: org.id,
				proyectoId: proyecto.id,
			});
			expect(listaRel.map((r: { id: number }) => r.id)).toEqual([rel.id]);

			const relAct = await datos(token, "actualizar_release", {
				organizacionId: org.id,
				proyectoId: proyecto.id,
				id: rel.id,
				estado: "publicado",
			});
			expect(relAct.estado).toBe("publicado");

			const artefacto = await datos(token, "subir_artefacto_release", {
				organizacionId: org.id,
				proyectoId: proyecto.id,
				id: rel.id,
				nombre: "checksums.txt",
				texto: "sha256sum ok",
				plataforma: "recursos",
			});
			expect(artefacto.nombre).toBe("checksums.txt");

			const enlaceSubida = await datos(token, "enlace_para_subir_artefacto", {
				organizacionId: org.id,
				proyectoId: proyecto.id,
				id: rel.id,
				plataforma: "android",
			});
			expect(enlaceSubida.maxMb).toBe(env.RELEASE_ARTEFACTO_MAX_MB);
			expect(enlaceSubida.endpointApi).toContain(
				`/releases/${rel.id}/artefactos?plataforma=android`,
			);

			const relDetalle = await datos(token, "obtener_release", {
				organizacionId: org.id,
				proyectoId: proyecto.id,
				id: rel.id,
			});
			expect(relDetalle.artefactos).toHaveLength(1);

			expect(
				(
					await herramienta(token, "eliminar_artefacto_release", {
						organizacionId: org.id,
						proyectoId: proyecto.id,
						id: rel.id,
						artefactoId: artefacto.id,
					})
				).isError,
			).toBe(false);
			expect(
				(
					await herramienta(token, "eliminar_release", {
						organizacionId: org.id,
						proyectoId: proyecto.id,
						id: rel.id,
					})
				).isError,
			).toBe(false);

			// Tickets de soporte
			const ticket = await prisma.ticket.create({
				data: {
					organizacionId: org.id,
					numero: 1,
					proyectoId: proyecto.id,
					creadoPorId: yo.usuarioId,
					titulo: "Falla en exportación",
					tipo: "falla",
				},
			});

			const tickets = await datos(token, "listar_tickets", {
				organizacionId: org.id,
			});
			expect(tickets.datos.map((t: { id: number }) => t.id)).toEqual([
				ticket.id,
			]);

			const notaInterna = await datos(token, "responder_ticket", {
				organizacionId: org.id,
				id: ticket.id,
				contenido: "Revisando logs del servidor",
				interno: true,
			});
			expect(notaInterna.interno).toBe(true);

			const ticketAct = await datos(token, "actualizar_ticket", {
				organizacionId: org.id,
				id: ticket.id,
				estado: "en_progreso",
				prioridad: "alta",
			});
			expect(ticketAct).toMatchObject({
				estado: "en_progreso",
				prioridad: "alta",
			});

			const convertida = await datos(token, "convertir_ticket_a_tarea", {
				organizacionId: org.id,
				id: ticket.id,
			});
			expect(typeof convertida.tareaId).toBe("number");

			const ticketDetalle = await datos(token, "obtener_ticket", {
				organizacionId: org.id,
				id: ticket.id,
			});
			expect(ticketDetalle.mensajes).toHaveLength(1);
			expect(ticketDetalle.tareas.map((t: { id: number }) => t.id)).toEqual([
				convertida.tareaId,
			]);

			expect(
				(
					await herramienta(token, "desvincular_tarea_ticket", {
						organizacionId: org.id,
						id: ticket.id,
						tareaId: convertida.tareaId,
					})
				).isError,
			).toBe(false);
			expect(
				(
					await herramienta(token, "vincular_tarea_ticket", {
						organizacionId: org.id,
						id: ticket.id,
						tareaId: convertida.tareaId,
					})
				).isError,
			).toBe(false);
		});

		it("debería propagar el origen MCP (tokenPersonalId y clientInfo.name) a comentarios y actividad", async () => {
			const tarea = await datos(token, "crear_tarea", {
				titulo: "Trazabilidad MCP",
			});
			const comentario = await datos(token, "comentar_tarea", {
				id: tarea.id,
				contenido: "Comentario desde MCP",
			});

			expect(comentario.tokenPersonalId).toBeGreaterThan(0);
			expect(comentario.clienteNombre).toBe("e2e");

			await despacharEventos();

			const actividad = await datos(token, "obtener_actividad", {
				tareaId: tarea.id,
			});
			const entradaComentario = actividad.datos.find(
				(e: { evento: string }) => e.evento === "tarea.comentada",
			);
			expect(entradaComentario).toMatchObject({
				tokenPersonalId: comentario.tokenPersonalId,
				clienteNombre: "e2e",
			});
		});

		it("debería devolver como error lo que la API rechaza", async () => {
			const ajena = await herramienta(token, "completar_tarea", {
				id: tareaAjena,
			});
			expect(ajena.isError).toBe(true);
			expect(ajena.texto).toContain("no encontrada");

			const invalida = await herramienta(token, "crear_tarea", { titulo: "" });
			expect(invalida.isError).toBe(true);
		});

		it("no debería ver los datos de otro usuario", async () => {
			const deZoe = (await conectar(sesionZoe)).access_token;

			const { datos: pendientes } = await datos(deZoe, "listar_pendientes");
			const { datos: notas } = await datos(deZoe, "buscar_notas");

			expect(pendientes.map((t: { titulo: string }) => t.titulo)).toEqual([
				"De Zoe",
			]);
			expect(notas).toEqual([]);
		});

		it("no debería admitir GET ni DELETE", async () => {
			const res = await app.request("/mcp", {
				headers: { Authorization: `Bearer ${token}` },
			});

			expect(res.status).toBe(405);
		});

		it("revocar la conexión debería pedir permiso de nuevo", async () => {
			const propio = (await conectar()).access_token;
			const lista = (await (
				await api("/api/tokens-personales", { token: sesion })
			).json()) as { id: number }[];
			const ultima = lista[0] as { id: number };

			await api(`/api/tokens-personales/${ultima.id}`, {
				method: "DELETE",
				token: sesion,
			});
			const res = await postMcp(propio, "tools/list");

			expect(res.status).toBe(401);
			expect(res.headers.get("WWW-Authenticate")).toContain(
				"resource_metadata",
			);
		});
	});
});
