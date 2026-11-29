import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { api, crearUsuario, login, vaciarUsuarios } from "@/test/e2e";
import { PrismaTareaRepository } from "../../repository/PrismaTareaRepository";

describe("Tareas personales (e2e)", () => {
	let ana: string;
	let beto: string;
	let tagAna: number;
	let tagBeto: number;

	const post = (token: string, ruta: string, body: unknown) =>
		api(ruta, { method: "POST", token, body });

	beforeAll(async () => {
		await vaciarUsuarios();
		await crearUsuario("ana@tareas.dev", "USUARIO");
		await crearUsuario("beto@tareas.dev", "USUARIO");
		ana = await login("ana@tareas.dev");
		beto = await login("beto@tareas.dev");
		tagAna = (await (await post(ana, "/api/tags", { nombre: "casa" })).json())
			.id;
		tagBeto = (await (await post(beto, "/api/tags", { nombre: "casa" })).json())
			.id;
	});

	it("crea una tarea con valores por defecto y sus tags", async () => {
		const res = await post(ana, "/api/tareas", {
			titulo: "Comprar pan",
			fechaVencimiento: "2026-11-15",
			tagIds: [tagAna],
		});

		expect(res.status).toBe(201);
		expect(await res.json()).toMatchObject({
			titulo: "Comprar pan",
			estado: "pendiente",
			prioridad: "media",
			fechaInicio: null,
			fechaVencimiento: "2026-11-15",
			tagIds: [tagAna],
		});
	});

	it("con Idempotency-Key el reintento no duplica la tarea", async () => {
		const crear = (clave: string, titulo: string, token = ana) =>
			api("/api/tareas", {
				method: "POST",
				token,
				body: { titulo },
				headers: { "Idempotency-Key": clave },
			});
		const cuantas = () =>
			prisma.tarea.count({ where: { titulo: { startsWith: "Sin red" } } });

		const primera = await crear("clave-1", "Sin red");
		const repetida = await crear("clave-1", "Sin red");
		expect(primera.status).toBe(201);
		expect(repetida.status).toBe(201);
		expect((await repetida.json()).id).toBe((await primera.json()).id);
		expect(await cuantas()).toBe(1);

		// La clave es por usuario, y un rechazo no la gasta.
		expect((await crear("clave-1", "Sin red de beto", beto)).status).toBe(201);
		expect((await crear("clave-2", "")).status).toBe(400);
		expect((await crear("clave-2", "Sin red 2")).status).toBe(201);
		expect(await cuantas()).toBe(3);
		await prisma.tarea.deleteMany({
			where: { titulo: { startsWith: "Sin red" } },
		});
	});

	it("rechaza tags de otro usuario y fechas incoherentes (400)", async () => {
		const ajeno = await post(ana, "/api/tareas", {
			titulo: "x",
			tagIds: [tagBeto],
		});
		expect(ajeno.status).toBe(400);

		const fechas = await post(ana, "/api/tareas", {
			titulo: "x",
			fechaInicio: "2026-11-02",
			fechaVencimiento: "2026-11-01",
		});
		expect(fechas.status).toBe(400);
	});

	it("otro usuario no ve ni toca la tarea (404)", async () => {
		const { datos } = await (await api("/api/tareas", { token: ana })).json();
		const id = datos[0].id;

		expect(
			(await api("/api/tareas", { token: beto }).then((r) => r.json()))
				.totalElementos,
		).toBe(0);
		expect((await api(`/api/tareas/${id}`, { token: beto })).status).toBe(404);
		const editar = await api(`/api/tareas/${id}`, {
			method: "PUT",
			token: beto,
			body: { titulo: "mía" },
		});
		expect(editar.status).toBe(404);
		const borrar = await api(`/api/tareas/${id}`, {
			method: "DELETE",
			token: beto,
		});
		expect(borrar.status).toBe(404);
	});

	it("filtra por estado y por tag, y un tag borrado sale de la tarea", async () => {
		await post(ana, "/api/tareas", { titulo: "Hecha", estado: "completada" });

		const completadas = await (
			await api("/api/tareas?estado=completada", { token: ana })
		).json();
		expect(completadas.datos.map((t: { titulo: string }) => t.titulo)).toEqual([
			"Hecha",
		]);
		const conTag = await (
			await api(`/api/tareas?tagId=${tagAna}`, { token: ana })
		).json();
		expect(conTag.totalElementos).toBe(1);

		await api(`/api/tags/${tagAna}`, { method: "DELETE", token: ana });
		const tarea = conTag.datos[0];
		const despues = await (
			await api(`/api/tareas/${tarea.id}`, { token: ana })
		).json();
		expect(despues.tagIds).toEqual([]);
	});

	it("borrado lógico: deja de verse pero la fila sigue", async () => {
		const { id } = await (
			await post(ana, "/api/tareas", { titulo: "Borrar" })
		).json();

		const res = await api(`/api/tareas/${id}`, {
			method: "DELETE",
			token: ana,
		});
		expect(res.status).toBe(204);
		expect((await api(`/api/tareas/${id}`, { token: ana })).status).toBe(404);
		expect(await prisma.tarea.findUnique({ where: { id } })).toMatchObject({
			deletedAt: expect.any(Date),
		});
	});

	it("papelera: lista las borradas, restaura y borra del todo solo lo suyo", async () => {
		const crear = async (titulo: string) =>
			(await (await post(ana, "/api/tareas", { titulo })).json()).id as number;
		const ids = async (ruta: string, token = ana) =>
			(await (await api(ruta, { token })).json()).datos.map(
				(d: { id: number }) => d.id,
			);
		const aRestaurar = await crear("Volverá");
		const aBorrar = await crear("Se va del todo");
		for (const id of [aRestaurar, aBorrar]) {
			await api(`/api/tareas/${id}`, { method: "DELETE", token: ana });
		}

		expect(await ids("/api/tareas/papelera")).toEqual(
			expect.arrayContaining([aRestaurar, aBorrar]),
		);
		expect(await ids("/api/tareas/papelera", beto)).not.toContain(aRestaurar);
		// Ajenas o vivas: no están en la papelera.
		expect(
			(
				await api(`/api/tareas/papelera/${aRestaurar}/restaurar`, {
					method: "POST",
					token: beto,
				})
			).status,
		).toBe(404);

		expect(
			(
				await api(`/api/tareas/papelera/${aRestaurar}/restaurar`, {
					method: "POST",
					token: ana,
				})
			).status,
		).toBe(204);
		expect(
			(await api(`/api/tareas/${aRestaurar}`, { token: ana })).status,
		).toBe(200);
		expect(
			(
				await api(`/api/tareas/papelera/${aRestaurar}`, {
					method: "DELETE",
					token: ana,
				})
			).status,
		).toBe(404);

		expect(
			(
				await api(`/api/tareas/papelera/${aBorrar}`, {
					method: "DELETE",
					token: ana,
				})
			).status,
		).toBe(204);
		expect(
			await prisma.tarea.findUnique({ where: { id: aBorrar } }),
		).toBeNull();
	});

	it("la purga borra del todo solo lo que lleva en la papelera más del plazo", async () => {
		const crear = async (titulo: string) =>
			(await (await post(ana, "/api/tareas", { titulo })).json()).id as number;
		const vieja = await crear("Borrada hace mucho");
		const reciente = await crear("Borrada hoy");
		const viva = await crear("Viva");
		for (const id of [vieja, reciente]) {
			await api(`/api/tareas/${id}`, { method: "DELETE", token: ana });
		}
		await prisma.tarea.update({
			where: { id: vieja },
			data: { deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) },
		});

		await new PrismaTareaRepository().purgarEliminadas(
			new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
		);

		const quedan = await prisma.tarea.findMany({
			where: { id: { in: [vieja, reciente, viva] } },
			select: { id: true },
		});
		expect(quedan.map((t) => t.id).sort()).toEqual([reciente, viva].sort());
	});

	it("recurrencia y subtareas: persiste checklist y al completar crea la siguiente ocurrencia (#57)", async () => {
		const res = await post(ana, "/api/tareas", {
			titulo: "Revisión semanal",
			fechaVencimiento: "2026-11-20",
			recurrencia: "semanal",
			subtareas: [{ titulo: "Paso 1", completada: true }, { titulo: "Paso 2" }],
		});
		expect(res.status).toBe(201);
		const creada = (await res.json()) as {
			id: number;
			recurrencia: string | null;
			subtareas: { id: number; titulo: string; completada: boolean }[];
		};
		expect(creada.recurrencia).toBe("semanal");
		expect(creada.subtareas).toEqual([
			expect.objectContaining({ titulo: "Paso 1", completada: true }),
			expect.objectContaining({ titulo: "Paso 2", completada: false }),
		]);

		const completar = await api(`/api/tareas/${creada.id}`, {
			method: "PUT",
			token: ana,
			body: { estado: "completada" },
		});
		expect(completar.status).toBe(200);

		const lista = (await (
			await api("/api/tareas?busqueda=Revisi%C3%B3n%20semanal", { token: ana })
		).json()) as {
			datos: {
				id: number;
				estado: string;
				fechaVencimiento: string | null;
				recurrencia: string | null;
				subtareas: { titulo: string; completada: boolean }[];
			}[];
		};
		const siguiente = lista.datos.find((t) => t.id !== creada.id);
		expect(siguiente).toMatchObject({
			estado: "pendiente",
			fechaVencimiento: "2026-11-27",
			recurrencia: "semanal",
			subtareas: [
				expect.objectContaining({ titulo: "Paso 1", completada: false }),
				expect.objectContaining({ titulo: "Paso 2", completada: false }),
			],
		});
	});

	it("actualizar no recrea las subtareas: conservan id, estado y orden (#215)", async () => {
		type Sub = { id: number; titulo: string; completada: boolean };
		const actualizar = async (id: number, body: unknown) => {
			const res = await api(`/api/tareas/${id}`, {
				method: "PUT",
				token: ana,
				body,
			});
			expect(res.status).toBe(200);
			return ((await res.json()) as { subtareas: Sub[] }).subtareas;
		};
		const res = await post(ana, "/api/tareas", {
			titulo: "Checklist estable",
			subtareas: [
				{ titulo: "Uno", completada: true },
				{ titulo: "Dos" },
				{ titulo: "Tres" },
			],
		});
		const { id, subtareas } = (await res.json()) as {
			id: number;
			subtareas: Sub[];
		};
		const [uno, dos, tres] = subtareas as [Sub, Sub, Sub];

		// Otro campo: la checklist no se toca.
		expect(await actualizar(id, { fechaVencimiento: "2026-12-01" })).toEqual(
			subtareas,
		);

		// Lista entera sin ids (móvil, escritorio): se emparejan por título.
		expect(
			await actualizar(id, {
				subtareas: [
					{ titulo: "Uno", completada: true },
					{ titulo: "Dos", completada: true },
					{ titulo: "Tres" },
				],
			}),
		).toEqual([uno, { ...dos, completada: true }, tres]);

		// Con ids: renombrar, reordenar, quitar y añadir.
		const final = await actualizar(id, {
			subtareas: [
				{ id: tres.id, titulo: "Tres bis" },
				{ id: uno.id, titulo: "Uno", completada: true },
				{ titulo: "Cuatro" },
			],
		});
		expect(final.slice(0, 2)).toEqual([
			{ id: tres.id, titulo: "Tres bis", completada: false },
			uno,
		]);
		expect(final[2]).toMatchObject({ titulo: "Cuatro", completada: false });
		expect(await prisma.subtarea.count({ where: { id: dos.id } })).toBe(0);
	});

	it("varias dependencias: bloquean hasta resolverse, sin ciclos y con papelera (#229)", async () => {
		const crear = async (titulo: string, extra: object = {}) =>
			(await (await post(ana, "/api/tareas", { titulo, ...extra })).json())
				.id as number;
		const put = (id: number, body: unknown, token = ana) =>
			api(`/api/tareas/${id}`, { method: "PUT", token, body });
		const leer = async (id: number) =>
			(await api(`/api/tareas/${id}`, { token: ana })).json();
		const [a, b, c] = [
			await crear("Dep A"),
			await crear("Dep B"),
			await crear("Dep C"),
		];
		const hija = await crear("Hija", { dependeDeIds: [a, b, c] });

		expect(await leer(hija)).toMatchObject({
			dependeDeIds: [a, b, c],
			dependeDeId: a,
			bloqueada: true,
			dependencias: [
				{ id: a, titulo: "Dep A", estado: "pendiente" },
				{ id: b, titulo: "Dep B", estado: "pendiente" },
				{ id: c, titulo: "Dep C", estado: "pendiente" },
			],
		});
		expect((await put(hija, { estado: "en_progreso" })).status).toBe(400);

		await put(a, { estado: "completada" });
		await put(b, { estado: "cancelada" });
		expect((await leer(hija)).bloqueada).toBe(true);
		await put(c, { estado: "completada" });
		expect((await leer(hija)).bloqueada).toBe(false);
		// Reabrir una dependencia vuelve a bloquear.
		await put(c, { estado: "pendiente" });
		expect((await leer(hija)).bloqueada).toBe(true);

		// Ciclo indirecto: c → hija → c.
		const ciclo = await put(c, { dependeDeIds: [hija] });
		expect(ciclo.status).toBe(400);
		expect(JSON.stringify(await ciclo.json())).toContain(
			"Dependencia circular",
		);
		// De otro usuario (otro sitio): rechazada.
		const ajena = (
			await (await post(beto, "/api/tareas", { titulo: "Ajena" })).json()
		).id;
		expect((await put(hija, { dependeDeIds: [ajena] })).status).toBe(400);

		// En la papelera deja de contar y vuelve al restaurarla, aunque se edite entretanto.
		await api(`/api/tareas/${c}`, { method: "DELETE", token: ana });
		expect(await leer(hija)).toMatchObject({
			dependeDeIds: [a, b],
			bloqueada: false,
		});
		await put(hija, { titulo: "Hija editada", dependeDeIds: [a, b] });
		await api(`/api/tareas/papelera/${c}/restaurar`, {
			method: "POST",
			token: ana,
		});
		expect(await leer(hija)).toMatchObject({
			dependeDeIds: [a, b, c],
			bloqueada: true,
		});

		// `dependeDeId` obsoleto: reenviar el mismo no pierde las demás; otro las sustituye.
		await put(hija, { dependeDeId: a });
		expect((await leer(hija)).dependeDeIds).toEqual([a, b, c]);
		await put(hija, { dependeDeId: b });
		expect((await leer(hija)).dependeDeIds).toEqual([b]);
		await put(hija, { dependeDeId: null });
		expect((await leer(hija)).dependeDeIds).toEqual([]);
	});
});
