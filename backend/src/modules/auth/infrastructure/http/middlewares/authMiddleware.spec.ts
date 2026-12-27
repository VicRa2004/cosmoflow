import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import { contexto } from "@/core/shared/infrastructure/contexto";
import {
	AuthMiddleware,
	type AuthEnv,
	CABECERA_CLIENTE_TOKEN,
} from "./authMiddleware";

const payload = { id: 1, email: "a@x.com", roles: ["USUARIO"] };

const tokenService = {
	verificarToken: (token: string) => {
		if (token !== "valido") throw new Error("jwt malformed");
		return payload;
	},
};

const app = new Hono<AuthEnv>();
app.use("*", (_c, next) => contexto.ejecutar({ requestId: "req-test" }, next));
const tokensPersonales = {
	ejecutar: async (token: string) =>
		token === "cfp_valido"
			? {
					...payload,
					alcances: null,
					tokenPersonalId: 42,
					clienteNombre: "Token CI",
				}
			: null,
};
const middleware = new AuthMiddleware(tokenService as never, tokensPersonales);
app.get("/", middleware.handle, (c) =>
	c.json({
		usuario: c.get("usuario"),
		tokenPersonalId: c.get("tokenPersonalId"),
		clienteNombre: c.get("clienteNombre"),
		ctx: contexto.actual(),
	}),
);
app.get("/sesion", middleware.handle, middleware.soloSesion, (c) =>
	c.text("ok"),
);

const request = (
	autorizacion?: string,
	ruta = "/",
	extraHeaders: Record<string, string> = {},
) =>
	app.request(ruta, {
		headers: {
			...(autorizacion ? { Authorization: autorizacion } : {}),
			...extraHeaders,
		},
	});

describe("AuthMiddleware", () => {
	it("debería publicar el usuario del JWT sin datos de token personal e ignorar cabecera de cliente", async () => {
		const res = await request("Bearer valido", "/", {
			[CABECERA_CLIENTE_TOKEN]: "FalsoAgente",
		});

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			usuario: payload,
			tokenPersonalId: null,
			clienteNombre: null,
			ctx: { requestId: "req-test", usuarioId: 1 },
		});
	});

	it("debería publicar el usuario y el origen de un token personal en contexto y Hono", async () => {
		const res = await request("Bearer cfp_valido");

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			usuario: payload,
			tokenPersonalId: 42,
			clienteNombre: "Token CI",
			ctx: {
				requestId: "req-test",
				usuarioId: 1,
				tokenPersonalId: 42,
				clienteNombre: "Token CI",
			},
		});
	});

	it("debería priorizar la cabecera de cliente MCP cuando se autentica con token personal", async () => {
		const res = await request("Bearer cfp_valido", "/", {
			[CABECERA_CLIENTE_TOKEN]: "claude-code",
		});

		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			tokenPersonalId: 42,
			clienteNombre: "claude-code",
			ctx: {
				usuarioId: 1,
				tokenPersonalId: 42,
				clienteNombre: "claude-code",
			},
		});
	});

	it("soloSesion debería aceptar un JWT y rechazar un token personal con código estable", async () => {
		expect((await request("Bearer valido", "/sesion")).status).toBe(200);
		const res = await request("Bearer cfp_valido", "/sesion");
		expect(res.status).toBe(403);
		const body = await res.json();
		expect(body).toMatchObject({ codigo: "REQUIERE_SESION" });
		expect("success" in body).toBe(false);
	});

	it("un fallo al resolver un token personal no debería parecer un token inválido", async () => {
		const conFallo = new Hono<AuthEnv>();
		conFallo.get(
			"/",
			new AuthMiddleware(tokenService as never, {
				ejecutar: () => Promise.reject(new Error("BD caída")),
			}).handle,
			(c) => c.text("ok"),
		);

		const res = await conFallo.request("/", {
			headers: { Authorization: "Bearer cfp_valido" },
		});

		expect(res.status).toBe(500);
	});

	it.each([
		["sin header", undefined],
		["sin esquema Bearer", "valido"],
		["Bearer vacío", "Bearer "],
		["token inválido", "Bearer otro"],
		["token personal inválido", "Bearer cfp_otro"],
	])("debería responder 401 %s", async (_, autorizacion) => {
		const res = await request(autorizacion);

		expect(res.status).toBe(401);
	});
});
