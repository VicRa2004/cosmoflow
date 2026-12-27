import { describe, expect, it } from "bun:test";
import { Hono } from "hono";
import z from "zod";
import { BaseError } from "../../domain/error/BaseError";
import { CODIGOS_ERROR } from "../../domain/error/codigosError";
import { ConflictoVersionError } from "../../domain/error/ConflictoVersionError";
import { Prisma } from "@/generated/prisma/client";
import { BaseController } from "./base.controller";

class ThrowingController extends BaseController {
	constructor(private readonly error: unknown) {
		super();
	}

	ejecutar = (c: Parameters<BaseController["ok"]>[0]) =>
		this.executeSafely(c, async () => {
			throw this.error;
		});
}

const request = (error: unknown) => {
	const app = new Hono();
	app.get("/", new ThrowingController(error).ejecutar);
	return app.request("/");
};

describe("BaseController.handleError", () => {
	it("debería propagar los errores inesperados al onError global", async () => {
		const app = new Hono();
		app.get("/", new ThrowingController(new Error("boom")).ejecutar);
		app.onError((err, c) => c.json({ error: err.message }, 500));

		const res = await app.request("/");

		expect(await res.json()).toEqual({ error: "boom" });
	});

	it("debería responder 409 con codigo CONFLICTO ante una violación de clave foránea de Prisma", async () => {
		const error = new Prisma.PrismaClientKnownRequestError("fk", {
			code: "P2003",
			clientVersion: "7",
		});

		const res = await request(error);
		const body = await res.json();

		expect(res.status).toBe(409);
		expect(body).toMatchObject({
			error: "Conflicto con datos existentes",
			codigo: CODIGOS_ERROR.CONFLICTO,
		});
	});

	it("debería responder 400 con codigo VALIDACION_FALLIDA y detalles para ZodError", async () => {
		let zodError: unknown;
		try {
			z.object({ titulo: z.string().min(1) }).parse({ titulo: "" });
		} catch (e) {
			zodError = e;
		}

		const res = await request(zodError);
		const body = await res.json();

		expect(res.status).toBe(400);
		expect(body.codigo).toBe(CODIGOS_ERROR.VALIDACION_FALLIDA);
		expect(body.detalles).toBeDefined();
	});

	it("debería incluir codigo y detalles cuando BaseError los define", async () => {
		const res = await request(
			new ConflictoVersionError(1, 2, { id: 5, version: 2 }),
		);
		const body = await res.json();

		expect(res.status).toBe(409);
		expect(body).toMatchObject({
			codigo: CODIGOS_ERROR.CONFLICTO_VERSION,
			detalles: {
				versionEsperada: 1,
				versionActual: 2,
				actual: { id: 5, version: 2 },
			},
		});
	});

	it("debería asignar un codigo derivado del estado HTTP si BaseError no especifica uno", async () => {
		const res = await request(new BaseError("No existe", 404));
		const body = await res.json();

		expect(res.status).toBe(404);
		expect(body).toMatchObject({
			error: "No existe",
			codigo: CODIGOS_ERROR.NO_ENCONTRADO,
		});
	});
});
