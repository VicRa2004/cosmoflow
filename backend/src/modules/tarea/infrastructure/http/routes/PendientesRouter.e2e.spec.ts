import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { api, crearUsuario, login } from "@/test/e2e";

// Los usuarios de tareas los vacía TareaRouter.e2e: aquí emails propios, sin vaciar.
describe("Vista de pendientes (e2e)", () => {
	let eva: string;
	let orgId: number;
	let equipoId: number;
	let proyectoId: number;
	let tagId: number;

	const crear = (token: string, body: Record<string, unknown>) =>
		api("/api/tareas", { method: "POST", token, body }).then((r) => r.json());

	beforeAll(async () => {
		const { id: evaId } = await crearUsuario("eva@pendientes.dev", "USUARIO");
		const { id: otroId } = await crearUsuario("otro@pendientes.dev", "USUARIO");
		eva = await login("eva@pendientes.dev");
		const otro = await login("otro@pendientes.dev");

		const tag = await (
			await api("/api/tags", {
				method: "POST",
				token: eva,
				body: { nombre: "Urgente" },
			})
		).json();
		tagId = tag.id;

		const org = await (
			await api("/api/organizaciones", {
				method: "POST",
				token: eva,
				body: { nombre: "Org Pendientes", color: "#6366f1" },
			})
		).json();
		orgId = org.id;
		// Un equipo exige al menos 2 miembros de la organización.
		await prisma.miembroOrganizacion.create({
			data: { organizacionId: orgId, usuarioId: otroId },
		});

		const equipo = await (
			await api(`/api/organizaciones/${orgId}/equipos`, {
				method: "POST",
				token: eva,
				body: {
					nombre: "Equipo Alpha",
					color: "#10b981",
					miembroIds: [evaId, otroId],
				},
			})
		).json();
		equipoId = equipo.id;

		const proyecto = await (
			await api(`/api/organizaciones/${orgId}/proyectos`, {
				method: "POST",
				token: eva,
				body: { nombre: "Proyecto Beta", equipoIds: [equipoId] },
			})
		).json();
		proyectoId = proyecto.id;
		// Sin estos ids las tareas de abajo se crearían como personales, sin error.
		expect([equipoId, proyectoId]).toEqual([
			expect.any(Number),
			expect.any(Number),
		]);

		await crear(eva, { titulo: "Sin fecha", tagIds: [tagId] });
		await crear(eva, { titulo: "Día 20", fechaVencimiento: "2026-11-20" });
		await crear(eva, {
			titulo: "Día 10 baja",
			prioridad: "baja",
			fechaVencimiento: "2026-11-10",
		});
		await crear(eva, {
			titulo: "Día 10 alta, en progreso",
			prioridad: "alta",
			estado: "en_progreso",
			fechaVencimiento: "2026-11-10",
			tagIds: [tagId],
		});
		await crear(eva, {
			titulo: "Org sin grupo",
			organizacionId: orgId,
			prioridad: "alta",
			fechaVencimiento: "2026-11-12",
		});
		await crear(eva, {
			titulo: "De equipo",
			equipoId,
			fechaVencimiento: "2026-11-15",
		});
		await crear(eva, {
			titulo: "De proyecto",
			proyectoId,
			estado: "en_progreso",
			fechaVencimiento: "2026-11-18",
		});
		await crear(eva, {
			titulo: "Completada",
			estado: "completada",
			fechaVencimiento: "2026-11-01",
		});
		await crear(eva, { titulo: "Cancelada", estado: "cancelada" });
		const borrada = await crear(eva, {
			titulo: "Borrada",
			fechaVencimiento: "2026-11-01",
		});
		await api(`/api/tareas/${borrada.id}`, { method: "DELETE", token: eva });
		await crear(otro, { titulo: "De otro", fechaVencimiento: "2026-11-01" });
	});

	it("ordena por vencimiento, luego prioridad, y deja las sin fecha al final", async () => {
		const res = await api("/api/tareas/pendientes", { token: eva });
		expect(res.status).toBe(200);
		const { datos, totalElementos } = await res.json();

		expect(datos.map((t: { titulo: string }) => t.titulo)).toEqual([
			"Día 10 alta, en progreso",
			"Día 10 baja",
			"Día 20",
			"Sin fecha",
		]);
		expect(totalElementos).toBe(4);
	});

	it("pagina", async () => {
		const { datos, totalPaginas } = await (
			await api("/api/tareas/pendientes?pagina=2&limite=3", { token: eva })
		).json();

		expect(datos.map((t: { titulo: string }) => t.titulo)).toEqual([
			"Sin fecha",
		]);
		expect(totalPaginas).toBe(2);
	});

	it("filtra por vencimiento (rango y sinFecha)", async () => {
		const rango = await (
			await api(
				"/api/tareas/pendientes?venceDesde=2026-11-10&venceHasta=2026-11-10",
				{ token: eva },
			)
		).json();
		expect(rango.datos.map((t: { titulo: string }) => t.titulo)).toEqual([
			"Día 10 alta, en progreso",
			"Día 10 baja",
		]);
		expect(rango.totalElementos).toBe(2);

		const sinFecha = await (
			await api("/api/tareas/pendientes?sinFecha=true", { token: eva })
		).json();
		expect(sinFecha.datos.map((t: { titulo: string }) => t.titulo)).toEqual([
			"Sin fecha",
		]);
		expect(sinFecha.totalElementos).toBe(1);
	});

	it("filtra por tipo, destino concreto, prioridad, estado, tag y combinaciones", async () => {
		const soloProyecto = await (
			await api("/api/tareas/pendientes?todas=true&tipo=proyecto", {
				token: eva,
			})
		).json();
		expect(soloProyecto.datos.map((t: { titulo: string }) => t.titulo)).toEqual(
			["De proyecto"],
		);

		const porEquipo = await (
			await api(`/api/tareas/pendientes?todas=true&equipoId=${equipoId}`, {
				token: eva,
			})
		).json();
		expect(porEquipo.datos.map((t: { titulo: string }) => t.titulo)).toEqual([
			"De equipo",
		]);

		const combinada = await (
			await api(
				`/api/tareas/pendientes?todas=true&prioridad=alta&estado=en_progreso&tagId=${tagId}`,
				{ token: eva },
			)
		).json();
		expect(combinada.datos.map((t: { titulo: string }) => t.titulo)).toEqual([
			"Día 10 alta, en progreso",
		]);
		expect(combinada.totalElementos).toBe(1);

		const orgSola = await (
			await api(`/api/tareas/pendientes?todas=true&organizacionId=${orgId}`, {
				token: eva,
			})
		).json();
		expect(orgSola.datos.map((t: { titulo: string }) => t.titulo)).toEqual([
			"Org sin grupo",
		]);
	});

	it("rechaza con 400 parámetros de filtro incompatibles", async () => {
		const sinFechaConRango = await api(
			"/api/tareas/pendientes?sinFecha=true&venceDesde=2026-11-10",
			{ token: eva },
		);
		expect(sinFechaConRango.status).toBe(400);

		const rangoInvertido = await api(
			"/api/tareas/pendientes?venceDesde=2026-11-20&venceHasta=2026-11-10",
			{ token: eva },
		);
		expect(rangoInvertido.status).toBe(400);
	});
});
