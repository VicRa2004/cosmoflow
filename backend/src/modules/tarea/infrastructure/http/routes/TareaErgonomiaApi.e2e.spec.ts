import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";
import { app } from "@/core/shared/infrastructure/http/server";
import { api, crearUsuario, login, vaciarUsuarios } from "@/test/e2e";

const MCP_VERSION = "2026-07-28";
const MCP_META = {
	"io.modelcontextprotocol/protocolVersion": MCP_VERSION,
	"io.modelcontextprotocol/clientInfo": { name: "e2e", version: "1.0.0" },
	"io.modelcontextprotocol/clientCapabilities": {},
};

const mcpCall = async (
	token: string,
	name: string,
	args: Record<string, unknown>,
) => {
	const res = await app.request("/mcp", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			"MCP-Protocol-Version": MCP_VERSION,
			"Mcp-Method": "tools/call",
			"Mcp-Name": name,
			Authorization: `Bearer ${token}`,
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name, arguments: args, _meta: MCP_META },
		}),
	});
	expect(res.status).toBe(200);
	return (
		(await res.json()) as {
			result: { isError?: boolean; content: { text: string }[] };
		}
	).result;
};

describe("Concurrencia optimista, códigos de error, filtros e idempotencia (e2e)", () => {
	let anaId: number;
	let betoId: number;
	let clienteId: number;
	let ana: string;
	let beto: string;
	let cliente: string;
	let orgId: number;
	let equipoId: number;
	let proyectoAId: number;
	let proyectoBId: number;
	let tagA: number;
	let tagB: number;

	const post = (
		token: string,
		ruta: string,
		body: unknown,
		headers?: Record<string, string>,
	) => api(ruta, { method: "POST", token, body, headers });

	beforeAll(async () => {
		await vaciarUsuarios();
		anaId = (await crearUsuario("ana@ergonomia.dev", "USUARIO")).id;
		betoId = (await crearUsuario("beto@ergonomia.dev", "USUARIO")).id;
		clienteId = (await crearUsuario("cli@ergonomia.dev", "USUARIO")).id;
		ana = await login("ana@ergonomia.dev");
		beto = await login("beto@ergonomia.dev");
		cliente = await login("cli@ergonomia.dev");

		orgId = (
			await (
				await post(ana, "/api/organizaciones", {
					nombre: "ErgonomiaOrg",
					color: "#6366f1",
				})
			).json()
		).id;
		await prisma.miembroOrganizacion.create({
			data: { organizacionId: orgId, usuarioId: betoId, tipo: "interno" },
		});
		await prisma.miembroOrganizacion.create({
			data: { organizacionId: orgId, usuarioId: clienteId, tipo: "cliente" },
		});

		equipoId = (
			await (
				await post(ana, `/api/organizaciones/${orgId}/equipos`, {
					nombre: "Core",
					color: "#10b981",
					miembroIds: [anaId, betoId],
				})
			).json()
		).id;
		proyectoAId = (
			await (
				await post(ana, `/api/organizaciones/${orgId}/proyectos`, {
					nombre: "Alpha",
					integranteIds: [anaId, betoId],
				})
			).json()
		).id;
		proyectoBId = (
			await (
				await post(ana, `/api/organizaciones/${orgId}/proyectos`, {
					nombre: "Beta",
					integranteIds: [anaId, betoId],
				})
			).json()
		).id;
		await prisma.accesoClienteProyecto.create({
			data: {
				organizacionId: orgId,
				usuarioId: clienteId,
				proyectoId: proyectoAId,
			},
		});

		tagA = (
			await (
				await post(ana, `/api/organizaciones/${orgId}/tags`, { nombre: "api" })
			).json()
		).id;
		tagB = (
			await (
				await post(ana, `/api/organizaciones/${orgId}/tags`, { nombre: "ax" })
			).json()
		).id;
	});

	it("gestiona version, ETag, If-Match, versionEsperada y 409 CONFLICTO_VERSION en tareas y notas", async () => {
		const resCrear = await post(ana, "/api/tareas", {
			titulo: "Concurrencia tarea",
			contenido: "Texto largo de prueba",
		});
		expect(resCrear.status).toBe(201);
		expect(resCrear.headers.get("ETag")).toBe('"v1"');
		const tarea = await resCrear.json();
		expect(tarea.version).toBe(1);

		const resGet = await api(`/api/tareas/${tarea.id}`, { token: ana });
		expect(resGet.headers.get("ETag")).toBe('"v1"');

		// Actualización válida con If-Match
		const resPut = await api(`/api/tareas/${tarea.id}`, {
			method: "PUT",
			token: ana,
			headers: { "If-Match": '"v1"' },
			body: { titulo: "Concurrencia v2" },
		});
		expect(resPut.status).toBe(200);
		expect(resPut.headers.get("ETag")).toBe('"v2"');
		expect((await resPut.json()).version).toBe(2);

		// Edición obsoleta con If-Match → 409 CONFLICTO_VERSION con estado actual
		const res409 = await api(`/api/tareas/${tarea.id}`, {
			method: "PUT",
			token: ana,
			headers: { "If-Match": '"v1"' },
			body: { titulo: "Pisada" },
		});
		expect(res409.status).toBe(409);
		expect(await res409.json()).toMatchObject({
			codigo: CODIGOS_ERROR.CONFLICTO_VERSION,
			detalles: {
				versionEsperada: 1,
				versionActual: 2,
				actual: { id: tarea.id, titulo: "Concurrencia v2", version: 2 },
			},
		});

		// Opt-in: sin If-Match ni versionEsperada sigue funcionando
		const resOptIn = await api(`/api/tareas/${tarea.id}`, {
			method: "PUT",
			token: ana,
			body: { titulo: "Sin version" },
		});
		expect(resOptIn.status).toBe(200);
		expect((await resOptIn.json()).version).toBe(3);

		// MCP propaga [CONFLICTO_VERSION] y detalles
		const mcpErr = await mcpCall(ana, "actualizar_tarea", {
			id: tarea.id,
			titulo: "MCP obsoleto",
			versionEsperada: 1,
		});
		expect(mcpErr.isError).toBe(true);
		expect(mcpErr.content[0]?.text).toContain("[CONFLICTO_VERSION]");
		expect(mcpErr.content[0]?.text).toContain('"versionActual":3');

		// Notas: mismo comportamiento
		const resNota = await post(ana, "/api/notas", {
			titulo: "Nota v1",
			contenido: "Hola",
		});
		expect(resNota.status).toBe(201);
		expect(resNota.headers.get("ETag")).toBe('"v1"');
		const nota = await resNota.json();
		expect(nota.version).toBe(1);

		const resNotaPut = await api(`/api/notas/${nota.id}`, {
			method: "PUT",
			token: ana,
			headers: { "If-Match": '"v1"' },
			body: { contenido: "Hola v2" },
		});
		expect(resNotaPut.status).toBe(200);
		expect(resNotaPut.headers.get("ETag")).toBe('"v2"');

		const resNota409 = await api(`/api/notas/${nota.id}`, {
			method: "PUT",
			token: ana,
			body: { contenido: "Obsoleto", versionEsperada: 1 },
		});
		expect(resNota409.status).toBe(409);
		expect(await resNota409.json()).toMatchObject({
			codigo: CODIGOS_ERROR.CONFLICTO_VERSION,
			detalles: {
				versionEsperada: 1,
				versionActual: 2,
				actual: { id: nota.id, contenido: "Hola v2", version: 2 },
			},
		});
	});

	it("devuelve códigos de error estables y formato unificado en bloqueos, ciclos y auth", async () => {
		const sinAuth = await api("/api/tareas");
		expect(sinAuth.status).toBe(401);
		const bodyAuth = await sinAuth.json();
		expect(bodyAuth.codigo).toBe(CODIGOS_ERROR.NO_AUTENTICADO);
		expect("success" in bodyAuth).toBe(false);

		const t1 = await (
			await post(ana, "/api/tareas", { titulo: "Base" })
		).json();
		const t2 = await (
			await post(ana, "/api/tareas", { titulo: "Dep", dependeDeIds: [t1.id] })
		).json();

		const bloqueada = await api(`/api/tareas/${t2.id}`, {
			method: "PUT",
			token: ana,
			body: { estado: "completada" },
		});
		expect(bloqueada.status).toBe(400);
		expect(await bloqueada.json()).toMatchObject({
			codigo: CODIGOS_ERROR.TAREA_BLOQUEADA,
			detalles: { dependenciaIds: [t1.id] },
		});

		const ciclo = await api(`/api/tareas/${t1.id}`, {
			method: "PUT",
			token: ana,
			body: { dependeDeIds: [t2.id] },
		});
		expect(ciclo.status).toBe(400);
		expect(await ciclo.json()).toMatchObject({
			codigo: CODIGOS_ERROR.DEPENDENCIA_CICLICA,
			detalles: { cicloIds: [t1.id, t2.id, t1.id] },
		});
	});

	it("soporta filtros avanzados, intersección AND de tags, proyección ligera y vistas combinadas con destino", async () => {
		const antesDeCrear = new Date(Date.now() - 1000).toISOString();
		const dep = await (
			await post(ana, "/api/tareas", {
				titulo: "Bloqueante",
				contenido: "Cuerpo secreto markdown",
				proyectoId: proyectoAId,
				prioridad: "alta",
				estado: "en_progreso",
				fechaVencimiento: "2027-01-10",
				tagIds: [tagA, tagB],
				responsableIds: [betoId],
			})
		).json();

		const bloq = await (
			await post(ana, "/api/tareas", {
				titulo: "Bloqueada sin asignar",
				contenido: "Contenido extenso",
				proyectoId: proyectoAId,
				prioridad: "baja",
				estado: "pendiente",
				fechaVencimiento: "2027-01-20",
				tagIds: [tagA],
				dependeDeIds: [dep.id],
			})
		).json();

		// Tarea en proyecto B asignada a Beto y en revisión para Ana
		const enRevB = await (
			await post(ana, "/api/tareas", {
				titulo: "Para revisar en Beta",
				proyectoId: proyectoBId,
				responsableIds: [betoId],
			})
		).json();
		await api(`/api/tareas/${enRevB.id}`, {
			method: "PUT",
			token: beto,
			body: { estado: "completada" },
		});

		const titulos = async (query: string, token = ana) => {
			const res = await api(`/api/tareas?${query}`, { token });
			expect(res.status).toBe(200);
			const data = await res.json();
			return data.datos.map((t: { titulo: string }) => t.titulo);
		};

		// Múltiples prioridades y estados
		expect(
			await titulos(
				`proyectoId=${proyectoAId}&prioridad=alta,baja&estado=pendiente,en_progreso`,
			),
		).toEqual(["Bloqueante", "Bloqueada sin asignar"]);

		// Intersección AND de tags
		expect(
			await titulos(`proyectoId=${proyectoAId}&tagId=${tagA},${tagB}`),
		).toEqual(["Bloqueante"]);

		// bloqueada y sinAsignar
		expect(await titulos(`proyectoId=${proyectoAId}&bloqueada=true`)).toEqual([
			bloq.titulo,
		]);
		expect(await titulos(`proyectoId=${proyectoAId}&bloqueada=false`)).toEqual([
			dep.titulo,
		]);
		expect(await titulos(`proyectoId=${proyectoAId}&sinAsignar=true`)).toEqual([
			bloq.titulo,
		]);

		// Rango de vencimiento y actualizadaDesde
		expect(
			await titulos(
				`proyectoId=${proyectoAId}&venceDesde=2027-01-01&venceHasta=2027-01-15`,
			),
		).toEqual([dep.titulo]);
		expect(
			await titulos(
				`proyectoId=${proyectoAId}&actualizadaDesde=${encodeURIComponent(antesDeCrear)}`,
			),
		).toHaveLength(2);
		expect(
			await titulos(
				`proyectoId=${proyectoAId}&actualizadaDesde=${encodeURIComponent("2099-01-01T00:00:00.000Z")}`,
			),
		).toEqual([]);

		// incluirContenido=false omite contenido; por defecto en REST viene completo
		const ligera = await (
			await api(
				`/api/tareas?proyectoId=${proyectoAId}&incluirContenido=false`,
				{
					token: ana,
				},
			)
		).json();
		expect(
			ligera.datos.every((t: { contenido: string }) => t.contenido === ""),
		).toBe(true);
		const completa = await (
			await api(`/api/tareas?proyectoId=${proyectoAId}`, { token: ana })
		).json();
		expect(
			completa.datos.find((t: { id: number }) => t.id === dep.id).contenido,
		).toBe("Cuerpo secreto markdown");

		// Combinar asignadas y porRevisar con proyectoId / organizacionId / equipoId
		expect(
			await titulos(`asignadas=true&proyectoId=${proyectoAId}`, beto),
		).toEqual([dep.titulo]);
		expect(
			await titulos(`asignadas=true&proyectoId=${proyectoBId}`, beto),
		).toEqual([enRevB.titulo]);
		expect(
			await titulos(`porRevisar=true&proyectoId=${proyectoBId}`, ana),
		).toEqual([enRevB.titulo]);
		expect(
			await titulos(`porRevisar=true&proyectoId=${proyectoAId}`, ana),
		).toEqual([]);
		expect(
			await titulos(`porRevisar=true&organizacionId=${orgId}`, ana),
		).toEqual([enRevB.titulo]);
		expect(await titulos(`asignadas=true&equipoId=${equipoId}`, beto)).toEqual(
			[],
		);
	});

	it("aplica Idempotency-Key en comentarios, lote, proyectos, releases y tickets/mensajes", async () => {
		const tarea = await (
			await post(ana, "/api/tareas", {
				titulo: "Para idempotencia",
				proyectoId: proyectoAId,
			})
		).json();

		// Comentarios
		const c1 = await post(
			ana,
			`/api/tareas/${tarea.id}/comentarios`,
			{ contenido: "Hola" },
			{ "Idempotency-Key": "idem-com-1" },
		);
		const c2 = await post(
			ana,
			`/api/tareas/${tarea.id}/comentarios`,
			{ contenido: "Hola" },
			{ "Idempotency-Key": "idem-com-1" },
		);
		expect(c1.status).toBe(201);
		expect(c2.status).toBe(201);
		expect((await c2.json()).id).toBe((await c1.json()).id);

		// Lote
		const l1 = await post(
			ana,
			"/api/tareas/lote",
			{ ids: [tarea.id], accion: "prioridad", prioridad: "alta" },
			{ "Idempotency-Key": "idem-lote-1" },
		);
		const l2 = await post(
			ana,
			"/api/tareas/lote",
			{ ids: [tarea.id], accion: "prioridad", prioridad: "alta" },
			{ "Idempotency-Key": "idem-lote-1" },
		);
		expect(l1.status).toBe(200);
		expect(await l2.json()).toEqual(await l1.json());

		// Proyectos
		const p1 = await post(
			ana,
			`/api/organizaciones/${orgId}/proyectos`,
			{ nombre: "Gamma", integranteIds: [anaId] },
			{ "Idempotency-Key": "idem-proy-1" },
		);
		const p2 = await post(
			ana,
			`/api/organizaciones/${orgId}/proyectos`,
			{ nombre: "Gamma", integranteIds: [anaId] },
			{ "Idempotency-Key": "idem-proy-1" },
		);
		expect(p1.status).toBe(201);
		expect((await p2.json()).id).toBe((await p1.json()).id);

		// Releases
		const r1 = await post(
			ana,
			`/api/organizaciones/${orgId}/proyectos/${proyectoAId}/releases`,
			{ version: "1.0.0", titulo: "Inicial" },
			{ "Idempotency-Key": "idem-rel-1" },
		);
		const r2 = await post(
			ana,
			`/api/organizaciones/${orgId}/proyectos/${proyectoAId}/releases`,
			{ version: "1.0.0", titulo: "Inicial" },
			{ "Idempotency-Key": "idem-rel-1" },
		);
		expect(r1.status).toBe(201);
		expect(r2.status).toBe(201);
		expect((await r2.json()).id).toBe((await r1.json()).id);

		// Tickets y mensajes
		const tk1 = await post(
			cliente,
			`/api/organizaciones/${orgId}/tickets`,
			{ titulo: "Error login", tipo: "falla", proyectoId: proyectoAId },
			{ "Idempotency-Key": "idem-tk-1" },
		);
		const tk2 = await post(
			cliente,
			`/api/organizaciones/${orgId}/tickets`,
			{ titulo: "Error login", tipo: "falla", proyectoId: proyectoAId },
			{ "Idempotency-Key": "idem-tk-1" },
		);
		expect(tk1.status).toBe(201);
		const ticketCreado = await tk1.json();
		expect((await tk2.json()).id).toBe(ticketCreado.id);

		const m1 = await post(
			cliente,
			`/api/organizaciones/${orgId}/tickets/${ticketCreado.id}/mensajes`,
			{ contenido: "Adjunto detalle" },
			{ "Idempotency-Key": "idem-msg-1" },
		);
		const m2 = await post(
			cliente,
			`/api/organizaciones/${orgId}/tickets/${ticketCreado.id}/mensajes`,
			{ contenido: "Adjunto detalle" },
			{ "Idempotency-Key": "idem-msg-1" },
		);
		expect(m1.status).toBe(201);
		expect((await m2.json()).id).toBe((await m1.json()).id);
	});
});
