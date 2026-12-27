import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import { BaseError } from "../../domain/error/BaseError";
import { CODIGOS_ERROR } from "../../domain/error/codigosError";
import {
	etagDeVersion,
	parsearIfMatch,
	resolverVersionEsperada,
} from "./concurrencia";

describe("concurrencia (ETag / If-Match)", () => {
	it("debería formatear la versión como ETag fuerte", () => {
		expect(etagDeVersion(1)).toBe('"v1"');
		expect(etagDeVersion(42)).toBe('"v42"');
	});

	it("debería parsear formatos válidos de If-Match e ignorar vacío o comodín", () => {
		expect(parsearIfMatch(undefined)).toBeUndefined();
		expect(parsearIfMatch("")).toBeUndefined();
		expect(parsearIfMatch("*")).toBeUndefined();
		expect(parsearIfMatch('"v3"')).toBe(3);
		expect(parsearIfMatch('W/"v3"')).toBe(3);
		expect(parsearIfMatch("v7")).toBe(7);
		expect(parsearIfMatch("12")).toBe(12);
	});

	it("debería rechazar cabeceras If-Match malformadas o no positivas", () => {
		for (const invalido of ["abc", '"v0"', "0", '"v-1"']) {
			let capturado: unknown;
			try {
				parsearIfMatch(invalido);
			} catch (e) {
				capturado = e;
			}
			expect(capturado).toBeInstanceOf(BaseError);
			expect((capturado as BaseError).code).toBe(400);
			expect((capturado as BaseError).codigo).toBe(
				CODIGOS_ERROR.VALIDACION_FALLIDA,
			);
		}
	});

	it("debería rechazar cuando If-Match y versionEsperada no coinciden", async () => {
		const app = new Hono();
		app.put("/", (c) => {
			try {
				const v = resolverVersionEsperada(c, 2);
				return c.json({ version: v });
			} catch (e) {
				const err = e as BaseError;
				return c.json({ error: err.message, codigo: err.codigo }, 400);
			}
		});

		const ok = await app.request("/", {
			method: "PUT",
			headers: { "If-Match": '"v2"' },
		});
		expect(ok.status).toBe(200);
		expect(await ok.json()).toEqual({ version: 2 });

		const conflicto = await app.request("/", {
			method: "PUT",
			headers: { "If-Match": '"v1"' },
		});
		expect(conflicto.status).toBe(400);
		expect(await conflicto.json()).toMatchObject({
			codigo: CODIGOS_ERROR.VALIDACION_FALLIDA,
		});
	});
});
