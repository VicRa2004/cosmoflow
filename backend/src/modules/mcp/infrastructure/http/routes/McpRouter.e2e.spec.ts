import { beforeAll, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { env } from "@/core/config/env";
import { prisma } from "@/core/config/prisma";
import { app } from "@/core/shared/infrastructure/http/server";
import { PrismaTokenPersonalRepository } from "@/modules/auth/infrastructure/repository/PrismaTokenPersonalRepository";
import { api, crearUsuario, login, vaciarUsuarios } from "@/test/e2e";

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
				"activar_recordatorio",
				"actualizar_nota",
				"actualizar_proyecto",
				"actualizar_recordatorio",
				"actualizar_tag",
				"actualizar_tarea",
				"buscar_notas",
				"comentar_tarea",
				"completar_tarea",
				"crear_carpeta",
				"crear_equipo",
				"crear_nota",
				"crear_proyecto",
				"crear_recordatorio",
				"crear_tag",
				"crear_tarea",
				"eliminar_nota",
				"eliminar_recordatorio",
				"eliminar_tag",
				"eliminar_tarea",
				"enlace_para_adjuntar",
				"listar_adjuntos",
				"listar_carpetas",
				"listar_comentarios",
				"listar_equipos",
				"listar_miembros",
				"listar_notificaciones",
				"listar_organizaciones",
				"listar_pendientes",
				"listar_plantillas",
				"listar_proyectos",
				"listar_recordatorios",
				"listar_tags",
				"listar_tareas",
				"listar_tareas_por_fechas",
				"marcar_notificaciones_leidas",
				"marcar_subtarea",
				"mostrar_nota",
				"mostrar_pendientes",
				"mostrar_tarea",
				"mover_tarea",
				"obtener_nota",
				"obtener_tarea",
				"pausar_recordatorio",
				"restaurar_nota",
				"restaurar_tarea",
				"subir_adjunto",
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

			expect(leida).toMatchObject({ isCifrada: true, contenido: "" });
			expect(leida.aviso).toContain("cifrada");
			expect(leida).not.toHaveProperty("sobre");
			expect(pisada.isError).toBe(true);
			expect(pisada.texto).toContain("cifrada");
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

		it("una conexión limitada solo debería hacer lo que permiten sus alcances", async () => {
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

			const leer = await herramienta(limitado, "listar_pendientes");
			const crear = await herramienta(limitado, "crear_tarea", {
				titulo: "No debería",
			});
			const notas = await herramienta(limitado, "buscar_notas");

			expect(cambio.status).toBe(204);
			expect(conexion?.esConexion).toBe(true);
			expect(autoampliar.status).toBe(403);
			expect(leer.isError).toBe(false);
			expect(crear.isError).toBe(true);
			expect(crear.texto).toContain("no tiene permiso");
			expect(notas.isError).toBe(true);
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
