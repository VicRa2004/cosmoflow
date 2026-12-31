import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { servirFrontend } from "./estaticos";

const js = "console.log('cosmoflow');".repeat(200);
const app = new Hono();
let dist: string;

beforeAll(() => {
	dist = mkdtempSync(path.join(tmpdir(), "dist-"));
	mkdirSync(path.join(dist, "assets"));
	writeFileSync(path.join(dist, "assets/index-abc.js"), js);
	writeFileSync(path.join(dist, "index.html"), "<!doctype html>");
	servirFrontend(app, dist);
});
afterAll(() => rmSync(dist, { recursive: true }));

const pedir = (ruta: string) =>
	app.request(ruta, { headers: { "Accept-Encoding": "gzip, br" } });

describe("servirFrontend", () => {
	it("debería comprimir los assets y dejarlos en caché para siempre", async () => {
		const res = await pedir("/assets/index-abc.js");
		const cuerpo = new Uint8Array(await res.arrayBuffer());

		expect(res.headers.get("Content-Encoding")).toBe("gzip");
		expect(res.headers.get("Cache-Control")).toContain("immutable");
		expect(new TextDecoder().decode(Bun.gunzipSync(cuerpo))).toBe(js);
	});

	it.each(["/", "/tareas/1", "/assets/borrado-xyz.js"])(
		"debería revalidar siempre el index.html que responde en %s",
		async (ruta) => {
			const res = await app.request(ruta);

			expect(await res.text()).toBe("<!doctype html>");
			expect(res.headers.get("Cache-Control")).toBe("no-cache");
		},
	);

	it("debería responder 404 en rutas de la API que no existen", async () => {
		expect((await pedir("/api/nada")).status).toBe(404);
	});
});
