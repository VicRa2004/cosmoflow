import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { api, crearUsuario, login, vaciarUsuarios } from "@/test/e2e";

describe("Métricas de tareas (e2e)", () => {
	let ana: string;
	let zoe: string;
	let anaId: number;
	let acme: number;

	const crear = async (body: Record<string, unknown>) =>
		(
			await (
				await api("/api/tareas", { method: "POST", token: ana, body })
			).json()
		).id as number;
	const estado = (tareaId: number, valor: string) =>
		api(`/api/tareas/${tareaId}`, {
			method: "PUT",
			token: ana,
			body: { estado: valor },
		});
	const marcas = (tareaId: number) =>
		prisma.tarea.findUniqueOrThrow({
			where: { id: tareaId },
			select: { iniciadaEn: true, revisionEn: true, completadaEn: true },
		});

	beforeAll(async () => {
		await vaciarUsuarios();
		await crearUsuario("ana@metricas.dev", "USUARIO");
		await crearUsuario("zoe@metricas.dev", "USUARIO");
		ana = await login("ana@metricas.dev");
		zoe = await login("zoe@metricas.dev");
		acme = (
			await (
				await api("/api/organizaciones", {
					method: "POST",
					token: ana,
					body: { nombre: "Acme", color: "#6366f1" },
				})
			).json()
		).id;
		const miembros = await (
			await api(`/api/organizaciones/${acme}/miembros`, { token: ana })
		).json();
		anaId = miembros[0].usuarioId;
	});

	it("el trigger marca inicio y fin al cambiar de estado, y vacía el fin al reabrir", async () => {
		const tareaId = await crear({ titulo: "Marcas", organizacionId: acme });
		expect(await marcas(tareaId)).toEqual({
			iniciadaEn: null,
			revisionEn: null,
			completadaEn: null,
		});

		await estado(tareaId, "en_progreso");
		const iniciada = (await marcas(tareaId)).iniciadaEn;
		expect(iniciada).toBeInstanceOf(Date);

		await estado(tareaId, "completada");
		const completa = await marcas(tareaId);
		expect(completa.iniciadaEn).toEqual(iniciada);
		expect(completa.completadaEn).toBeInstanceOf(Date);

		await estado(tareaId, "pendiente");
		expect((await marcas(tareaId)).completadaEn).toBeNull();
		expect((await marcas(tareaId)).iniciadaEn).toEqual(iniciada);
	});

	it("una tarea creada ya completada queda marcada", async () => {
		const tareaId = await crear({ titulo: "Hecha", estado: "completada" });
		const m = await marcas(tareaId);
		expect(m.iniciadaEn).toBeInstanceOf(Date);
		expect(m.completadaEn).toBeInstanceOf(Date);
	});

	it("devuelve las métricas de la organización; fuera de ella, 404", async () => {
		const hecha = await crear({
			titulo: "Entregada",
			organizacionId: acme,
			responsableIds: [anaId],
		});
		await estado(hecha, "en_progreso");
		await estado(hecha, "completada");
		await crear({
			titulo: "Vencida",
			organizacionId: acme,
			fechaVencimiento: "2020-01-01",
		});

		const ruta = `/api/tareas/metricas?organizacionId=${acme}`;
		const res = await api(ruta, { token: ana });
		expect(res.status).toBe(200);
		const m = await res.json();
		expect(m.entregas.porOrganizacion).toEqual([
			{ organizacionId: acme, completadas: 1 },
		]);
		expect(m.personas).toEqual([
			expect.objectContaining({ usuarioId: anaId, completadas: 1 }),
		]);
		expect(m.tiempos.cicloHoras).not.toBeNull();
		expect(m.salud).toMatchObject({ vencidas: 1, sinResponsable: 2 });

		expect((await api(ruta, { token: zoe })).status).toBe(404);
		expect(
			(await api("/api/tareas/metricas?proyectoId=1", { token: ana })).status,
		).toBe(400);
	});

	it("sin organización son las del usuario: personales y en las que es responsable", async () => {
		const m = await (await api("/api/tareas/metricas", { token: ana })).json();
		expect(m.entregas.porOrganizacion).toEqual([
			{ organizacionId: acme, completadas: 1 },
			{ organizacionId: null, completadas: 1 },
		]);
		expect(
			(await (await api("/api/tareas/metricas", { token: zoe })).json())
				.entregas.porSemana,
		).toEqual([]);
	});
});
