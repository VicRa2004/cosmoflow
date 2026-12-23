import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { app } from "@/core/shared/infrastructure/http/server";
import { api, crearUsuario, login } from "@/test/e2e";
import { PrismaAdjuntoRepository } from "../../repository/PrismaAdjuntoRepository";

const PNG = new Uint8Array([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2,
]);

function subir(token: string | null, datos: Uint8Array) {
	const form = new FormData();
	form.append("archivo", new File([datos], "a.png", { type: "image/png" }));
	return app.request("/api/adjuntos", {
		method: "POST",
		headers: token ? { Authorization: `Bearer ${token}` } : {},
		body: form,
	});
}

// Emails propios y sin vaciar: otros e2e vacían los usuarios al empezar.
describe("Adjuntos (e2e)", () => {
	let ana: string;
	let beto: string;

	beforeAll(async () => {
		await crearUsuario("ana@adjuntos.dev", "USUARIO");
		await crearUsuario("beto@adjuntos.dev", "USUARIO");
		ana = await login("ana@adjuntos.dev");
		beto = await login("beto@adjuntos.dev");
	});

	it("sin token → 401", async () => {
		expect((await subir(null, PNG)).status).toBe(401);
	});

	it("rechaza lo que no es imagen (400) y lo que pasa de 5 MB (413)", async () => {
		expect(
			(await subir(ana, new TextEncoder().encode("<script>"))).status,
		).toBe(400);
		const grande = new Uint8Array(6 * 1024 * 1024);
		grande.set(PNG);
		expect((await subir(ana, grande)).status).toBe(413);
	});

	it("sube una imagen y solo la sirve a su dueño", async () => {
		const subida = await subir(ana, PNG);
		expect(subida.status).toBe(201);
		const { url, tipo } = await subida.json();
		expect(url).toMatch(/^\/api\/adjuntos\/\d+$/);
		expect(tipo).toBe("image/png");

		const imagen = await api(url, { token: ana });
		expect(imagen.status).toBe(200);
		expect(imagen.headers.get("content-type")).toBe("image/png");
		expect(new Uint8Array(await imagen.arrayBuffer())).toEqual(PNG);

		expect((await api(url, { token: beto })).status).toBe(404);
		expect((await api(url)).status).toBe(401);
	});

	it("huérfanas: las que no enlaza ninguna tarea ni nota (tampoco borrada)", async () => {
		const idDe = async () =>
			Number((await (await subir(ana, PNG)).json()).url.split("/").pop());
		const [enNota, enTareaBorrada, huerfana] = [
			await idDe(),
			await idDe(),
			await idDe(),
		];
		const crear = (ruta: string, body: unknown) =>
			api(ruta, { method: "POST", token: ana, body }).then((r) => r.json());
		// `${huerfana}0` es otra imagen: no debe contar como enlace a `huerfana`.
		await crear("/api/notas", {
			titulo: "Con imagen",
			contenido: `![](/api/adjuntos/${enNota}) ![](/api/adjuntos/${huerfana}0)`,
		});
		const tarea = await crear("/api/tareas", {
			titulo: "Con imagen",
			contenido: `![](/api/adjuntos/${enTareaBorrada})`,
		});
		await api(`/api/tareas/${tarea.id}`, { method: "DELETE", token: ana });
		const ayer = new Date(Date.now() - 25 * 60 * 60 * 1000);
		await prisma.adjunto.updateMany({
			where: { id: { in: [enNota, enTareaBorrada, huerfana] } },
			data: { createdAt: ayer },
		});

		const huerfanas = (
			await new PrismaAdjuntoRepository().buscarHuerfanos(
				new Date(Date.now() - 60 * 60 * 1000),
				1000,
			)
		).map((a) => a.id);

		expect(huerfanas).toContain(huerfana);
		expect(huerfanas).not.toContain(enNota);
		expect(huerfanas).not.toContain(enTareaBorrada);
	});

	it("huérfanas: las de quien tiene una nota cifrada no se borran (no se sabe si las usa)", async () => {
		const id = Number(
			(await (await subir(ana, PNG)).json()).url.split("/").pop(),
		);
		const nota = await (
			await api("/api/notas", {
				method: "POST",
				token: ana,
				body: { titulo: "Privada", contenido: `![](/api/adjuntos/${id})` },
			})
		).json();
		await prisma.adjunto.update({
			where: { id },
			data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
		});
		const sobre = {
			v: 1,
			alg: "A256GCM",
			kdf: {
				alg: "argon2id",
				m: 65536,
				t: 3,
				p: 1,
				salt: btoa("s".repeat(16)),
			},
			nonce: btoa("n".repeat(12)),
			datos: btoa("d".repeat(32)),
		};
		const cifrada = await api(`/api/notas/${nota.id}`, {
			method: "PUT",
			token: ana,
			body: { sobre },
		});
		expect(cifrada.status).toBe(200);

		const huerfanas = await new PrismaAdjuntoRepository().buscarHuerfanos(
			new Date(Date.now() - 60 * 60 * 1000),
			1000,
		);
		expect(huerfanas.map((a) => a.id)).not.toContain(id);
	});
});
