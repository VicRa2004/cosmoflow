import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { api, crearUsuario, login } from "@/test/e2e";

// Emails propios y sin vaciar: otros e2e vacían los usuarios al empezar.
describe("Notas personales (e2e)", () => {
	let ana: string;
	let beto: string;
	let tagAna: number;
	let tagBeto: number;

	const post = (token: string, ruta: string, body: unknown) =>
		api(ruta, { method: "POST", token, body }).then((r) => r.json());
	const titulos = (pagina: { datos: { titulo: string }[] }) =>
		pagina.datos.map((n) => n.titulo);

	beforeAll(async () => {
		await crearUsuario("ana@notas.dev", "USUARIO");
		await crearUsuario("beto@notas.dev", "USUARIO");
		ana = await login("ana@notas.dev");
		beto = await login("beto@notas.dev");
		tagAna = (await post(ana, "/api/tags", { nombre: "viajes" })).id;
		tagBeto = (await post(beto, "/api/tags", { nombre: "viajes" })).id;
	});

	it("crea notas, busca en título y contenido y ordena por última edición", async () => {
		const lisboa = await post(ana, "/api/notas", {
			titulo: "Lisboa",
			contenido: "Ver el **tranvía** 28",
			tagIds: [tagAna],
		});
		expect(lisboa).toMatchObject({ titulo: "Lisboa", tagIds: [tagAna] });
		await post(ana, "/api/notas", { titulo: "Compra", contenido: "pan" });

		const todas = await (await api("/api/notas", { token: ana })).json();
		expect(titulos(todas)).toEqual(["Compra", "Lisboa"]);

		// Editar la sube arriba.
		await api(`/api/notas/${lisboa.id}`, {
			method: "PUT",
			token: ana,
			body: { contenido: "Ver el **tranvía** 28 y Belém" },
		});
		const despues = await (await api("/api/notas", { token: ana })).json();
		expect(titulos(despues)).toEqual(["Lisboa", "Compra"]);

		const porContenido = await (
			await api("/api/notas?busqueda=TRANVÍA", { token: ana })
		).json();
		expect(titulos(porContenido)).toEqual(["Lisboa"]);
		const porTag = await (
			await api(`/api/notas?tagId=${tagAna}`, { token: ana })
		).json();
		expect(titulos(porTag)).toEqual(["Lisboa"]);
	});

	it("el índice trae todas las notas del dueño, sin contenido y con filtros", async () => {
		const indice = await (
			await api("/api/notas/indice", { token: ana })
		).json();
		expect(indice.map((n: { titulo: string }) => n.titulo)).toEqual([
			"Lisboa",
			"Compra",
		]);
		expect(Object.keys(indice[0]).sort()).toEqual([
			"carpetaId",
			"color",
			"createdAt",
			"id",
			"isCifrada",
			"isFijada",
			"titulo",
			"updatedAt",
		]);

		const porContenido = await (
			await api("/api/notas/indice?busqueda=TRANVÍA", { token: ana })
		).json();
		expect(porContenido).toHaveLength(1);
		expect(
			await (await api("/api/notas/indice", { token: beto })).json(),
		).toEqual([]);
		expect(
			(await api("/api/notas/indice?proyectoId=999999", { token: ana })).status,
		).toBe(404);
	});

	it("backlinks: las notas del dueño que la enlazan con [[…]], sin ella misma", async () => {
		const destino = await post(ana, "/api/notas", {
			titulo: "Oporto",
			contenido: "Me enlazo a [[Oporto]]",
		});
		await post(ana, "/api/notas", {
			titulo: "Ruta",
			contenido: "Primero [[oporto|la ciudad]] y luego [[Oporto 2]]",
		});
		await post(ana, "/api/notas", { titulo: "Otra", contenido: "Oporto" });

		const res = await api(`/api/notas/${destino.id}/enlaces-entrantes`, {
			token: ana,
		});
		expect((await res.json()).map((n: { titulo: string }) => n.titulo)).toEqual(
			["Ruta"],
		);
		const ajena = await api(`/api/notas/${destino.id}/enlaces-entrantes`, {
			token: beto,
		});
		expect(ajena.status).toBe(404);
	});

	it("historial: guarda lo anterior al editar (una vez por tramo) y lo restaura", async () => {
		const nota = await post(ana, "/api/notas", {
			titulo: "Diario",
			contenido: "v1",
		});
		const editar = (contenido: string) =>
			api(`/api/notas/${nota.id}`, {
				method: "PUT",
				token: ana,
				body: { contenido },
			});
		const versiones = async () =>
			(await (
				await api(`/api/notas/${nota.id}/versiones`, { token: ana })
			).json()) as { id: number; titulo: string }[];

		await editar("v2");
		await editar("v3");
		const [v1, ...resto] = await versiones();
		expect(resto).toEqual([]);
		expect(v1).toMatchObject({ titulo: "Diario" });
		const detalle = await (
			await api(`/api/notas/${nota.id}/versiones/${v1?.id}`, { token: ana })
		).json();
		expect(detalle.contenido).toBe("v1");

		const restaurada = await post(
			ana,
			`/api/notas/${nota.id}/versiones/${v1?.id}/restaurar`,
			{},
		);
		expect(restaurada.contenido).toBe("v1");
		// Lo que había (v3) queda como versión nueva.
		const [ultima] = await versiones();
		const v3 = await (
			await api(`/api/notas/${nota.id}/versiones/${ultima?.id}`, {
				token: ana,
			})
		).json();
		expect(v3.contenido).toBe("v3");

		expect(
			(await api(`/api/notas/${nota.id}/versiones`, { token: beto })).status,
		).toBe(404);
	});

	it("una nota personal solo la ve su dueño (404) y no admite tags ajenos (400)", async () => {
		const [nota] = (await (await api("/api/notas", { token: ana })).json())
			.datos;

		expect(
			(await (await api("/api/notas", { token: beto })).json()).totalElementos,
		).toBe(0);
		expect((await api(`/api/notas/${nota.id}`, { token: beto })).status).toBe(
			404,
		);
		const editar = await api(`/api/notas/${nota.id}`, {
			method: "PUT",
			token: beto,
			body: { titulo: "mía" },
		});
		expect(editar.status).toBe(404);
		const borrar = await api(`/api/notas/${nota.id}`, {
			method: "DELETE",
			token: beto,
		});
		expect(borrar.status).toBe(404);

		const ajeno = await api("/api/notas", {
			method: "POST",
			token: ana,
			body: { titulo: "x", tagIds: [tagBeto] },
		});
		expect(ajeno.status).toBe(400);
	});

	it("borrado lógico: deja de verse pero la fila sigue", async () => {
		const { id } = await post(ana, "/api/notas", { titulo: "Borrar" });

		const res = await api(`/api/notas/${id}`, { method: "DELETE", token: ana });
		expect(res.status).toBe(204);
		expect((await api(`/api/notas/${id}`, { token: ana })).status).toBe(404);
		expect(await prisma.nota.findUnique({ where: { id } })).toMatchObject({
			deletedAt: expect.any(Date),
		});
	});

	it("papelera: restaura (a la raíz si su carpeta ya no existe) y borra del todo", async () => {
		const carpeta = await post(ana, "/api/carpetas", { nombre: "Viejas" });
		const enCarpeta = await post(ana, "/api/notas", {
			titulo: "En carpeta",
			carpetaId: carpeta.id,
		});
		const suelta = await post(ana, "/api/notas", { titulo: "Suelta" });
		for (const id of [enCarpeta.id, suelta.id]) {
			await api(`/api/notas/${id}`, { method: "DELETE", token: ana });
		}
		// La carpeta se borra a mano en la BD: al restaurar ya no existe.
		await prisma.carpetaNota.update({
			where: { id: carpeta.id },
			data: { deletedAt: new Date() },
		});

		const papelera = await (
			await api("/api/notas/papelera", { token: ana })
		).json();
		expect(titulos(papelera)).toEqual(
			expect.arrayContaining(["En carpeta", "Suelta"]),
		);
		const deBeto = await (
			await api("/api/notas/papelera", { token: beto })
		).json();
		expect(titulos(deBeto)).not.toContain("Suelta");
		expect(
			(
				await api(`/api/notas/papelera/${suelta.id}`, {
					method: "DELETE",
					token: beto,
				})
			).status,
		).toBe(404);

		const restaurada = await api(
			`/api/notas/papelera/${enCarpeta.id}/restaurar`,
			{ method: "POST", token: ana },
		);
		expect(restaurada.status).toBe(204);
		expect(
			await (await api(`/api/notas/${enCarpeta.id}`, { token: ana })).json(),
		).toMatchObject({ titulo: "En carpeta", carpetaId: null });

		expect(
			(
				await api(`/api/notas/papelera/${suelta.id}`, {
					method: "DELETE",
					token: ana,
				})
			).status,
		).toBe(204);
		expect(
			await prisma.nota.findUnique({ where: { id: suelta.id } }),
		).toBeNull();
	});

	it("nota cifrada: borra el historial, no admite contenido en claro y no sale en la búsqueda", async () => {
		const sobre = {
			v: 1,
			alg: "A256GCM",
			kdf: {
				alg: "argon2id",
				m: 65536,
				t: 3,
				p: 1,
				salt: Buffer.alloc(16, 1).toString("base64"),
			},
			nonce: Buffer.alloc(12, 2).toString("base64"),
			datos: Buffer.alloc(40, 3).toString("base64"),
		};
		// Como la crean el móvil y el escritorio: la respuesta se guarda para los reintentos.
		const crear = async () =>
			(
				await api("/api/notas", {
					method: "POST",
					token: ana,
					headers: { "Idempotency-Key": "diario-1" },
					body: { titulo: "Diario", contenido: "secretísimo" },
				})
			).json();
		const nota = await crear();
		const ruta = `/api/notas/${nota.id}`;
		const put = (body: unknown) =>
			api(ruta, { method: "PUT", token: ana, body });
		const leer = async (r: string) =>
			(await api(r, { token: ana })).json() as Promise<never>;

		await put({ contenido: "secretísimo v2" });
		expect(await leer(`${ruta}/versiones`)).toHaveLength(1);

		expect((await put({ sobre: { ...sobre, nonce: "corto" } })).status).toBe(
			400,
		);
		expect((await put({ sobre })).status).toBe(200);
		expect(await leer(ruta)).toMatchObject({
			isCifrada: true,
			contenido: "",
			sobre,
		});
		expect(await leer(`${ruta}/versiones`)).toEqual([]);
		expect((await put({ contenido: "pisada" })).status).toBe(409);
		// Un cliente antiguo ve la nota vacía: reenviarla vacía no toca el sobre.
		expect((await put({ titulo: "Diario", contenido: "" })).status).toBe(200);
		expect(await leer(ruta)).toMatchObject({ isCifrada: true, sobre });
		expect(await crear()).toMatchObject({ id: nota.id, contenido: "" });
		expect((await put({ titulo: "Diario 2", isFijada: true })).status).toBe(
			200,
		);

		const listado = await leer("/api/notas?limite=100");
		const enLista = (listado as { datos: { id: number }[] }).datos.find(
			(n) => n.id === nota.id,
		);
		expect(enLista).toMatchObject({ isCifrada: true });
		expect(enLista).not.toHaveProperty("sobre");
		const indice = await leer("/api/notas/indice");
		expect(
			(indice as { id: number }[]).find((n) => n.id === nota.id),
		).toMatchObject({ isCifrada: true });
		expect(await leer("/api/notas?busqueda=secretísimo")).toMatchObject({
			datos: [],
		});

		const copia = await post(ana, `${ruta}/duplicar`, {});
		expect(copia).toMatchObject({ isCifrada: true, sobre });
		const exportado = await leer("/api/cuenta/exportacion");
		expect(
			(exportado as { notas: { id: number }[] }).notas.find(
				(n) => n.id === nota.id,
			),
		).toMatchObject({ contenido: "", sobre });

		expect((await put({ sobre: null })).status).toBe(400);
		expect((await put({ sobre: null, contenido: "abierta" })).status).toBe(200);
		expect(await leer(ruta)).toMatchObject({
			isCifrada: false,
			contenido: "abierta",
			sobre: null,
		});
	});
});
