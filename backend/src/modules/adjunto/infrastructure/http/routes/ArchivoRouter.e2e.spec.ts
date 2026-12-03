import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { app } from "@/core/shared/infrastructure/http/server";
import { api, crearUsuario, login } from "@/test/e2e";
import { PrismaAdjuntoRepository } from "../../repository/PrismaAdjuntoRepository";

const texto = (s: string) => new TextEncoder().encode(s);
const PDF = texto("%PDF-1.7\n%%EOF");
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3]);

function subir(ruta: string, token: string, nombre: string, datos: Uint8Array) {
	const form = new FormData();
	// El tipo que declara el cliente no cuenta: se mira la extensión y los bytes.
	form.append(
		"archivo",
		new File([datos], nombre, { type: "application/pdf" }),
	);
	return app.request(`${ruta}/archivos`, {
		method: "POST",
		headers: { Authorization: `Bearer ${token}` },
		body: form,
	});
}

// Emails propios y sin vaciar: otros e2e vacían los usuarios al empezar.
describe("Archivos de tareas y notas (e2e)", () => {
	let ana: string;
	let beto: string;
	let tarea: string;
	let nota: string;

	beforeAll(async () => {
		await crearUsuario("ana@archivos.dev", "USUARIO");
		await crearUsuario("beto@archivos.dev", "USUARIO");
		ana = await login("ana@archivos.dev");
		beto = await login("beto@archivos.dev");
		const crear = (ruta: string) =>
			api(ruta, {
				method: "POST",
				token: ana,
				body: { titulo: "Con archivos" },
			})
				.then((r) => r.json())
				.then((d) => `${ruta}/${d.id}`);
		tarea = await crear("/api/tareas");
		nota = await crear("/api/notas");
	});

	it("sube un .sql, un .pdf, un .docx y un .zip y los descarga como adjunto", async () => {
		const sql = texto("CREATE TABLE ñandú (id int);");
		for (const [nombre, datos, tipo] of [
			["itvhback_vacío.sql", sql, "text/plain; charset=utf-8"],
			["informe.pdf", PDF, "application/pdf"],
			[
				"acta.docx",
				ZIP,
				"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			],
			["fuentes.zip", ZIP, "application/zip"],
		] as const) {
			const subida = await subir(tarea, ana, nombre, datos);
			expect(subida.status).toBe(201);
			const archivo = await subida.json();
			expect(archivo).toMatchObject({ nombre, tipo, bytes: datos.byteLength });
			expect(archivo.autor.nombre).toBeString();

			const descarga = await api(archivo.url, { token: ana });
			expect(descarga.status).toBe(200);
			expect(descarga.headers.get("content-type")).toBe(tipo);
			expect(descarga.headers.get("content-disposition")).toStartWith(
				"attachment;",
			);
			expect(descarga.headers.get("x-content-type-options")).toBe("nosniff");
			expect(new Uint8Array(await descarga.arrayBuffer())).toEqual(datos);
		}
		const lista = await (await api(`${tarea}/archivos`, { token: ana })).json();
		expect(lista.map((a: { nombre: string }) => a.nombre)).toEqual([
			"fuentes.zip",
			"acta.docx",
			"informe.pdf",
			"itvhback_vacío.sql",
		]);
	});

	it("rechaza tipos fuera de la lista y binarios renombrados (400)", async () => {
		expect((await subir(nota, ana, "virus.pdf", EXE)).status).toBe(400);
		expect(
			(await subir(nota, ana, "pagina.html", texto("<script>"))).status,
		).toBe(400);
		expect(
			(await subir(nota, ana, "dibujo.svg", texto("<svg onload=x>"))).status,
		).toBe(400);
	});

	it("rechaza un archivo que supera el máximo (413)", async () => {
		const grande = new Uint8Array(26 * 1024 * 1024);
		grande.set(PDF);
		expect((await subir(nota, ana, "grande.pdf", grande)).status).toBe(413);
	});

	it("quien no ve la tarea o nota no lista, sube, baja ni quita sus archivos (404)", async () => {
		const { url, id } = await (
			await subir(nota, ana, "a.txt", texto("hola"))
		).json();
		expect((await api(`${nota}/archivos`, { token: beto })).status).toBe(404);
		expect((await subir(nota, beto, "b.txt", texto("x"))).status).toBe(404);
		expect((await api(url, { token: beto })).status).toBe(404);
		expect((await api(url, { method: "DELETE", token: beto })).status).toBe(
			404,
		);
		// Ni por la ruta de las imágenes ni a través de otra tarea o nota.
		expect((await api(`/api/adjuntos/${id}`, { token: ana })).status).toBe(404);
		expect((await api(`${tarea}/archivos/${id}`, { token: ana })).status).toBe(
			404,
		);
	});

	it("quita un archivo", async () => {
		const { url } = await (
			await subir(nota, ana, "borrar.md", texto("# x"))
		).json();
		expect((await api(url, { method: "DELETE", token: ana })).status).toBe(204);
		expect((await api(url, { token: ana })).status).toBe(404);
	});

	it("un archivo adjunto no es huérfano hasta que se purga su tarea", async () => {
		const { id: tareaId } = await api("/api/tareas", {
			method: "POST",
			token: ana,
			body: { titulo: "Se purgará" },
		}).then((r) => r.json());
		const { id } = await (
			await subir(`/api/tareas/${tareaId}`, ana, "a.csv", texto("a,b"))
		).json();
		await prisma.adjunto.update({
			where: { id },
			data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
		});
		const huerfanos = async () =>
			(
				await new PrismaAdjuntoRepository().buscarHuerfanos(
					new Date(Date.now() - 60 * 60 * 1000),
					1000,
				)
			).map((a) => a.id);

		expect(await huerfanos()).not.toContain(id);
		await prisma.tarea.delete({ where: { id: tareaId } });
		expect(await huerfanos()).toContain(id);
	});
});
