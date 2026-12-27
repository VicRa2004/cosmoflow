import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { env } from "@/core/config/env";
import { contexto } from "./contexto";
import { log } from "./logger";

describe("logger", () => {
	const entornoOriginal = env.NODE_ENV;

	afterEach(() => {
		(env as { NODE_ENV: string }).NODE_ENV = entornoOriginal;
	});

	it("incluye tokenPersonalId y clienteNombre en el JSON de producción cuando existen en el contexto", () => {
		(env as { NODE_ENV: string }).NODE_ENV = "prod";
		const espia = spyOn(console, "log").mockImplementation(() => {});

		try {
			contexto.ejecutar(
				{
					requestId: "req-42",
					usuarioId: 7,
					tokenPersonalId: 19,
					clienteNombre: "Claude Code",
				},
				() => {
					log.info("peticion", { status: 200 });
				},
			);

			expect(espia).toHaveBeenCalledTimes(1);
			const linea = JSON.parse(String(espia.mock.calls[0]?.[0]));
			expect(linea).toEqual({
				level: "info",
				requestId: "req-42",
				usuarioId: 7,
				tokenPersonalId: 19,
				clienteNombre: "Claude Code",
				mensaje: "peticion",
				status: 200,
			});
		} finally {
			espia.mockRestore();
		}
	});

	it("omite tokenPersonalId y clienteNombre en sesiones humanas", () => {
		(env as { NODE_ENV: string }).NODE_ENV = "prod";
		const espia = spyOn(console, "log").mockImplementation(() => {});

		try {
			contexto.ejecutar({ requestId: "req-43", usuarioId: 7 }, () => {
				log.info("peticion");
			});

			const linea = JSON.parse(String(espia.mock.calls[0]?.[0]));
			expect(linea).toEqual({
				level: "info",
				requestId: "req-43",
				usuarioId: 7,
				mensaje: "peticion",
			});
			expect("tokenPersonalId" in linea).toBe(false);
			expect("clienteNombre" in linea).toBe(false);
		} finally {
			espia.mockRestore();
		}
	});
});
