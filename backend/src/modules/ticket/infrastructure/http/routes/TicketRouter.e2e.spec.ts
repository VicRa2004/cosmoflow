import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { app } from "@/core/shared/infrastructure/http/server";
import { PrismaAdjuntoRepository } from "@/modules/adjunto/infrastructure/repository/PrismaAdjuntoRepository";
import { api, crearUsuario, login, vaciarUsuarios } from "@/test/e2e";
import { CerrarTicketsResueltosUseCase } from "../../../application/useCases/CambiarTicketUseCases";
import { haceDias } from "../../../domain/Ticket";
import { PrismaTicketRepository } from "../../repository/PrismaTicketRepository";

const PDF = new TextEncoder().encode("%PDF-1.7\n%%EOF");

describe("Tickets (e2e)", () => {
	const t: Record<string, string> = {};
	const id: Record<string, number> = {};
	let org: number;
	let base: string;
	let proyecto: number;
	let otroProyecto: number;
	let ticket: number;

	const pedir = async (
		quien: string,
		metodo: string,
		ruta: string,
		body?: unknown,
	) => {
		const res = await api(ruta, { method: metodo, token: t[quien], body });
		const texto = await res.text();
		return { status: res.status, texto, datos: texto && JSON.parse(texto) };
	};
	const subir = (quien: string, ruta: string) => {
		const form = new FormData();
		form.append("archivo", new File([PDF], "a.pdf"));
		return app.request(ruta, {
			method: "POST",
			headers: { Authorization: `Bearer ${t[quien]}` },
			body: form,
		});
	};
	const nuevo = (quien: string, extra: object = {}) =>
		pedir(quien, "POST", base, { titulo: "No carga", tipo: "falla", ...extra });

	beforeAll(async () => {
		await vaciarUsuarios();
		for (const quien of ["ana", "beto", "carla", "dora"]) {
			id[quien] = (await crearUsuario(`${quien}@tickets.dev`, "USUARIO")).id;
			t[quien] = await login(`${quien}@tickets.dev`);
		}
		org = (
			await pedir("ana", "POST", "/api/organizaciones", {
				nombre: "Soporte",
				color: "#6366f1",
			})
		).datos.id;
		base = `/api/organizaciones/${org}/tickets`;
		const crearProyecto = async (nombre: string) =>
			(
				await pedir("ana", "POST", `/api/organizaciones/${org}/proyectos`, {
					nombre,
					integranteIds: [id.ana],
				})
			).datos.id;
		proyecto = await crearProyecto("Uno");
		otroProyecto = await crearProyecto("Dos");
		await prisma.miembroOrganizacion.create({
			data: { organizacionId: org, usuarioId: id.beto as number },
		});
		for (const quien of ["carla", "dora"]) {
			const usuarioId = id[quien] as number;
			await prisma.miembroOrganizacion.create({
				data: { organizacionId: org, usuarioId, tipo: "cliente" },
			});
			await prisma.accesoClienteProyecto.create({
				data: { organizacionId: org, usuarioId, proyectoId: proyecto },
			});
		}
	});

	it("numera sin repetir aunque lleguen a la vez", async () => {
		const creados = await Promise.all(
			Array.from({ length: 8 }, () => nuevo("dora")),
		);
		expect(creados.map((c) => c.status)).toEqual(Array(8).fill(201));
		const numeros = creados.map((c) => c.datos.numero).sort((a, b) => a - b);
		expect(numeros).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
	});

	it("el cliente abre en su proyecto y ve solo los suyos; el equipo, en su nombre", async () => {
		expect((await nuevo("carla", { proyectoId: otroProyecto })).status).toBe(
			404,
		);
		const creado = await nuevo("carla", { proyectoId: proyecto });
		expect(creado.status).toBe(201);
		expect(creado.datos).not.toHaveProperty("asignadoA");
		ticket = creado.datos.id;
		const enSuNombre = await nuevo("ana", {
			clienteId: id.carla,
			titulo: "Por teléfono",
		});
		expect(enSuNombre.datos.creadoPor.id).toBe(id.carla);

		const suyos = (await pedir("carla", "GET", base)).datos;
		expect(suyos.totalElementos).toBe(2);
		// El filtro por cliente no le sirve para ver los de otro.
		expect(
			(await pedir("carla", "GET", `${base}?clienteId=${id.dora}`)).datos
				.totalElementos,
		).toBe(2);
		const filtrar = async (q: string) =>
			(await pedir("ana", "GET", `${base}?${q}`)).datos.totalElementos;
		expect(await filtrar("limite=2")).toBe(10);
		expect(await filtrar(`clienteId=${id.carla}`)).toBe(2);
		expect(await filtrar(`proyectoId=${proyecto}`)).toBe(1);
		expect(await filtrar("busqueda=teléfono")).toBe(1);
		expect(await filtrar("numero=9&sinAsignar=true&tipo=falla")).toBe(1);
		expect((await pedir("beto", "GET", base)).status).toBe(403);
		// El de otro cliente es como si no existiera.
		expect((await pedir("dora", "GET", `${base}/${ticket}`)).status).toBe(404);
	});

	it("hilo: estados, primera respuesta y notas internas ocultas", async () => {
		const ruta = `${base}/${ticket}`;
		const estado = async () => (await pedir("ana", "GET", ruta)).datos;
		const nota = await pedir("ana", "POST", `${ruta}/mensajes`, {
			contenido: "SECRETO interno",
			interno: true,
		});
		expect(nota.status).toBe(201);
		expect(await estado()).toMatchObject({
			estado: "abierto",
			primeraRespuestaEn: null,
		});

		await pedir("ana", "POST", `${ruta}/mensajes`, { contenido: "Revisamos" });
		expect(await estado()).toMatchObject({ estado: "esperando_cliente" });
		expect((await estado()).primeraRespuestaEn).not.toBeNull();
		await pedir("carla", "POST", `${ruta}/mensajes`, { contenido: "Vale" });
		expect((await estado()).estado).toBe("en_progreso");

		const suyo = await pedir("carla", "GET", ruta);
		expect(suyo.texto).not.toContain("SECRETO");
		expect(suyo.datos.mensajes).toHaveLength(2);
		for (const oculto of ["eventos", "tareas", "asignadoA", "categoria"]) {
			expect(suyo.datos).not.toHaveProperty(oculto);
		}
		expect(
			(await pedir("carla", "GET", `${base}?busqueda=SECRETO`)).datos,
		).toMatchObject({ totalElementos: 0 });
		expect(
			(await pedir("carla", "PUT", ruta, { prioridad: "alta" })).status,
		).toBe(403);
	});

	it("los archivos de una nota interna no llegan al cliente, ni por URL directa", async () => {
		const ruta = `${base}/${ticket}`;
		const notaId = (await pedir("ana", "GET", ruta)).datos.mensajes[0].id;
		const interno = await (
			await subir("ana", `${ruta}/archivos?mensajeId=${notaId}`)
		).json();
		const suyo = await (await subir("carla", `${ruta}/archivos`)).json();

		const lista = (await pedir("carla", "GET", `${ruta}/archivos`)).datos;
		expect(lista.map((a: { id: number }) => a.id)).toEqual([suyo.id]);
		expect((await api(suyo.url, { token: t.carla })).status).toBe(200);
		expect((await api(interno.url, { token: t.ana })).status).toBe(200);
		for (const [quien, url] of [
			["carla", interno.url],
			["carla", `/api/adjuntos/${interno.id}`],
			["ana", `/api/adjuntos/${interno.id}`],
			["dora", suyo.url],
		] as const) {
			expect((await api(url, { token: t[quien] })).status).toBe(404);
		}
		expect(
			(await api(interno.url, { method: "DELETE", token: t.carla })).status,
		).toBe(404);
		expect(
			(await subir("carla", `${ruta}/archivos?mensajeId=${notaId}`)).status,
		).toBe(404);
		// La limpieza de huérfanos no se los lleva.
		const huerfanos = await new PrismaAdjuntoRepository().buscarHuerfanos(
			new Date(Date.now() + 60_000),
			1000,
		);
		expect(huerfanos.map((h) => h.id)).not.toContain(interno.id);
	});

	it("cambios con historial; el asignado es del equipo y deja de serlo al salir", async () => {
		const ruta = `${base}/${ticket}`;
		expect(
			(await pedir("ana", "PUT", ruta, { asignadoAId: id.carla })).status,
		).toBe(400);
		const cambiado = await pedir("ana", "PUT", ruta, {
			asignadoAId: id.beto,
			prioridad: "alta",
		});
		expect(cambiado.datos.asignadoA.id).toBe(id.beto);
		const { eventos } = (await pedir("ana", "GET", ruta)).datos;
		expect(eventos.map((e: { tipo: string }) => e.tipo)).toEqual(
			expect.arrayContaining(["creado", "estado", "prioridad", "asignado"]),
		);
		expect(
			(
				await pedir(
					"ana",
					"DELETE",
					`/api/organizaciones/${org}/miembros/${id.beto}`,
				)
			).status,
		).toBe(204);
		expect((await pedir("ana", "GET", ruta)).datos.asignadoA).toBeNull();
	});

	it("cierra a los 7 días y el cliente reabre hasta 14 desde que se resolvió", async () => {
		const ruta = `${base}/${ticket}`;
		await pedir("ana", "PUT", ruta, { estado: "resuelto" });
		const resueltoHace = (dias: number) =>
			prisma.ticket.update({
				where: { id: ticket },
				data: { resueltoEn: haceDias(dias, new Date()) },
			});
		const cerrar = new CerrarTicketsResueltosUseCase(
			new PrismaTicketRepository(),
			{ ejecutar: <T>(f: () => Promise<T>) => f() },
		);
		const estado = async () => (await pedir("carla", "GET", ruta)).datos;

		await resueltoHace(6);
		await cerrar.ejecutar();
		expect((await estado()).estado).toBe("resuelto");
		await resueltoHace(8);
		await Promise.all([cerrar.ejecutar(), cerrar.ejecutar()]);
		expect((await estado()).estado).toBe("cerrado");
		expect(
			await prisma.ticketEvento.count({
				where: {
					ticketId: ticket,
					actorId: null,
					datos: { path: ["a"], equals: "cerrado" },
				},
			}),
		).toBe(1);

		expect(
			(await pedir("carla", "POST", `${ruta}/reabrir`)).datos,
		).toMatchObject({
			estado: "en_progreso",
			resueltoEn: null,
			cerradoEn: null,
		});
		await pedir("carla", "POST", `${ruta}/cerrar`);
		await resueltoHace(15);
		const tarde = await pedir("carla", "POST", `${ruta}/reabrir`);
		expect(tarde.status).toBe(409);
		expect(tarde.datos.error).toContain("abre un ticket nuevo");
		expect(
			(await pedir("carla", "POST", `${ruta}/mensajes`, { contenido: "x" }))
				.status,
		).toBe(409);
	});

	it("convertir, vincular y desvincular tareas", async () => {
		const ruta = `${base}/${ticket}`;
		const convertida = await pedir(
			"ana",
			"POST",
			`${ruta}/tareas/convertir`,
			{},
		);
		expect(convertida.status).toBe(201);
		const { tareaId } = convertida.datos;
		const tarea = (await pedir("ana", "GET", `/api/tareas/${tareaId}`)).datos;
		expect(tarea).toMatchObject({ proyectoId: proyecto, titulo: "No carga" });
		expect(tarea.contenido).toContain(`/tickets/${ticket}`);
		expect((await pedir("ana", "GET", ruta)).datos.tareas).toMatchObject([
			{ id: tareaId },
		]);
		expect(
			(await pedir("carla", "POST", `${ruta}/tareas/convertir`, {})).status,
		).toBe(403);
		expect(
			(await pedir("ana", "DELETE", `${ruta}/tareas/${tareaId}`)).status,
		).toBe(204);
		expect(
			(await pedir("ana", "POST", `${ruta}/tareas`, { tareaId })).status,
		).toBe(204);
		const personal = (
			await pedir("ana", "POST", "/api/tareas", { titulo: "mía" })
		).datos.id;
		expect(
			(await pedir("ana", "POST", `${ruta}/tareas`, { tareaId: personal }))
				.status,
		).toBe(404);

		// General: hace falta destino, y de esta organización.
		const general = (await nuevo("carla")).datos.id;
		const convertir = (body: object) =>
			pedir("ana", "POST", `${base}/${general}/tareas/convertir`, body);
		expect((await convertir({})).status).toBe(400);
		const ajena = (
			await pedir("ana", "POST", "/api/organizaciones", {
				nombre: "Otra",
				color: "#6366f1",
			})
		).datos.id;
		expect((await convertir({ organizacionId: ajena })).status).toBe(404);
		expect((await convertir({ organizacionId: org })).status).toBe(201);
		// Y el ticket no existe desde la otra organización.
		expect(
			(
				await pedir(
					"ana",
					"GET",
					`/api/organizaciones/${ajena}/tickets/${ticket}`,
				)
			).status,
		).toBe(404);
	});

	it("categorías: sin repetidas, y la borrada se conserva pero no se elige", async () => {
		const ruta = `/api/organizaciones/${org}/categorias-ticket`;
		const crear = (nombre: string) => pedir("ana", "POST", ruta, { nombre });
		const altas = await Promise.all([crear("Pagos"), crear("pagos")]);
		expect(altas.map((r) => r.status).sort()).toEqual([201, 409]);
		const categoriaId = altas.find((r) => r.status === 201)?.datos.id;
		expect(
			(
				await pedir("ana", "PUT", `${ruta}/${categoriaId}`, {
					nombre: "Cobros",
				})
			).status,
		).toBe(200);
		expect((await nuevo("carla", { categoriaId })).status).toBe(403);
		const porElEquipo = () =>
			nuevo("ana", { clienteId: id.carla, categoriaId });
		const conCategoria = (await porElEquipo()).datos.id;

		expect(
			(await pedir("ana", "DELETE", `${ruta}/${categoriaId}`)).status,
		).toBe(204);
		expect((await pedir("ana", "GET", ruta)).datos).toEqual([]);
		expect(
			(await pedir("ana", "GET", `${base}/${conCategoria}`)).datos.categoria,
		).toEqual({ id: categoriaId, nombre: "Cobros" });
		expect((await porElEquipo()).status).toBe(400);
		expect(
			(await pedir("ana", "DELETE", `${ruta}/${categoriaId}`)).status,
		).toBe(404);
		expect((await crear("Cobros")).status).toBe(201);
	});

	it("con el proyecto borrado se convierte indicando destino", async () => {
		const enDos = (
			await nuevo("ana", { clienteId: id.carla, proyectoId: proyecto })
		).datos.id;
		await prisma.proyecto.update({
			where: { id: proyecto },
			data: { deletedAt: new Date() },
		});
		const convertir = (body: object) =>
			pedir("ana", "POST", `${base}/${enDos}/tareas/convertir`, body);
		const sinDestino = await convertir({});
		expect(sinDestino.status).toBe(400);
		expect(sinDestino.datos.error).toContain("se borró");
		expect((await convertir({ organizacionId: org })).status).toBe(201);
		await prisma.proyecto.update({
			where: { id: proyecto },
			data: { deletedAt: null },
		});
	});

	it("un cliente revocado pierde el acceso", async () => {
		expect(
			(
				await pedir(
					"ana",
					"DELETE",
					`/api/organizaciones/${org}/clientes/${id.carla}`,
				)
			).status,
		).toBe(204);
		for (const ruta of [
			base,
			`${base}/${ticket}`,
			`${base}/${ticket}/archivos`,
		]) {
			expect((await pedir("carla", "GET", ruta)).status).toBe(404);
		}
	});
});
