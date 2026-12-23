import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { api, crearUsuario, login, vaciarUsuarios } from "@/test/e2e";

describe("Preferencias de interfaz (e2e)", () => {
	const t: Record<string, string> = {};
	const ruta = "/api/preferencias";

	beforeAll(async () => {
		await vaciarUsuarios();
		for (const quien of ["ana", "beto"]) {
			await crearUsuario(`${quien}@preferencias.dev`, "USUARIO");
			t[quien] = await login(`${quien}@preferencias.dev`);
		}
	});

	it("sin guardar nada, devuelve las predeterminadas", async () => {
		const res = await api(ruta, { token: t.ana });
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			markdownFuente: "inter",
			pendientesNotas: false,
			pendientesOrganizaciones: null,
			ordenNotas: "nombre",
			proyectosFijados: {},
			decoracionNavidena: true,
		});
	});

	it("guarda solo lo enviado y cada usuario ve las suyas", async () => {
		const put = await api(ruta, {
			method: "PUT",
			token: t.ana,
			body: {
				markdownFuente: "serif",
				pendientesOrganizaciones: 30,
				ordenNotas: "modificada",
				decoracionNavidena: false,
			},
		});
		expect(put.status).toBe(200);

		expect(await (await api(ruta, { token: t.ana })).json()).toMatchObject({
			markdownFuente: "serif",
			markdownTamano: "normal",
			pendientesOrganizaciones: 30,
			ordenNotas: "modificada",
			decoracionNavidena: false,
		});
		expect(await (await api(ruta, { token: t.beto })).json()).toMatchObject({
			markdownFuente: "inter",
		});
	});

	it("rechaza opciones o valores desconocidos", async () => {
		for (const body of [
			{ markdownFuente: "comic" },
			{ otra: true },
			{ proyectosFijados: { "1": [1, 2, 3, 4, 5, 6] } },
		]) {
			expect(
				(await api(ruta, { method: "PUT", token: t.ana, body })).status,
			).toBe(400);
		}
	});

	it("un fijado borrado o sin acceso no ocupa cupo y vuelve al restaurar", async () => {
		const org = await (
			await api("/api/organizaciones", {
				method: "POST",
				token: t.ana,
				body: { nombre: "Org", color: "#6366f1" },
			})
		).json();
		const ids: number[] = [];
		for (let i = 0; i < 6; i++) {
			const { id } = await prisma.proyecto.create({
				data: { organizacionId: org.id, nombre: `P${i}` },
			});
			ids.push(id);
		}
		const [borrado, ...resto] = ids as [number, ...number[]];
		const fijar = async (token: string | undefined, fijados: number[]) =>
			(
				await (
					await api(ruta, {
						method: "PUT",
						token,
						body: { proyectosFijados: { [org.id]: fijados } },
					})
				).json()
			).proyectosFijados[org.id];
		const fijados = async () =>
			(await (await api(ruta, { token: t.ana })).json()).proyectosFijados[
				org.id
			];

		await fijar(t.ana, ids.slice(0, 5));
		await api(`/api/organizaciones/${org.id}/proyectos/${borrado}`, {
			method: "DELETE",
			token: t.ana,
		});
		expect(await fijados()).toEqual(ids.slice(1, 5));
		expect(await fijar(t.ana, resto)).toEqual(resto);

		// Restaurar (aún sin endpoint): los 5 actuales ganan y él espera sitio.
		await prisma.proyecto.update({
			where: { id: borrado },
			data: { deletedAt: null },
		});
		expect(await fijados()).toEqual(resto);
		expect(await fijar(t.ana, resto.slice(1))).toEqual([
			...resto.slice(1),
			borrado,
		]);

		// Quien no es de la organización no puede fijar sus proyectos.
		expect(await fijar(t.beto, ids.slice(0, 2))).toEqual([]);
	});
});
