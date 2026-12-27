import { beforeEach, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import {
	api,
	crearUsuario,
	despacharEventos,
	login,
	vaciarUsuarios,
} from "@/test/e2e";

const RUTA = "/api/tokens-personales";

describe("Tokens personales (e2e)", () => {
	let jwt: string;
	let usuarioId: number;

	const crearToken = async (
		sesion = jwt,
		nombre = "Claude Code",
		alcances: string[] | null = null,
	) => {
		const res = await api(RUTA, {
			method: "POST",
			token: sesion,
			body: { nombre, ...(alcances !== null && { alcances }) },
		});
		expect(res.status).toBe(201);
		return (await res.json()) as { id: number; token: string; pista: string };
	};

	const estado = async (ruta: string, token: string) =>
		(await api(ruta, { token })).status;

	beforeEach(async () => {
		await vaciarUsuarios();
		usuarioId = (await crearUsuario("ana@x.com", "USUARIO")).id;
		jwt = await login("ana@x.com");
	});

	it("debería mostrar el token solo al crearlo y guardar únicamente su hash", async () => {
		const { id, token, pista } = await crearToken();

		expect(token).toMatch(/^cfp_[a-f0-9]{96}$/);
		expect(token.endsWith(pista)).toBe(true);

		const lista = await (await api(RUTA, { token: jwt })).json();
		expect(lista).toEqual([
			{
				id,
				nombre: "Claude Code",
				pista,
				createdAt: expect.any(String),
				ultimoUsoEn: null,
				esConexion: false,
				alcances: null,
			},
		]);

		const fila = await prisma.tokenPersonal.findUniqueOrThrow({
			where: { id },
		});
		expect(fila.tokenHash).not.toContain(token);
		expect(fila.tokenHash).toHaveLength(64);
	});

	it("debería autenticar con los mismos permisos que el usuario", async () => {
		const { token } = await crearToken();

		expect(await estado("/api/tareas", token)).toBe(200);
		// La auditoría es solo de ADMIN: el token no da más que la sesión.
		expect(await estado("/api/auditoria", jwt)).toBe(403);
		expect(await estado("/api/auditoria", token)).toBe(403);
	});

	it("debería dar 401 con un token inexistente", async () => {
		const { token } = await crearToken();

		expect(await estado("/api/tareas", `${token}0`)).toBe(401);
	});

	it("debería dar 401 al revocarlo y sacarlo de la lista", async () => {
		const { id, token } = await crearToken();

		const res = await api(`${RUTA}/${id}`, { method: "DELETE", token: jwt });

		expect(res.status).toBe(204);
		expect(await estado("/api/tareas", token)).toBe(401);
		expect(await (await api(RUTA, { token: jwt })).json()).toEqual([]);
		expect(
			(await api(`${RUTA}/${id}`, { method: "DELETE", token: jwt })).status,
		).toBe(404);
	});

	it("debería dar 401 si el usuario se elimina o se desactiva", async () => {
		const { token } = await crearToken();

		await prisma.usuario.update({
			where: { id: usuarioId },
			data: { isActivo: false },
		});
		expect(await estado("/api/tareas", token)).toBe(401);

		await prisma.usuario.update({
			where: { id: usuarioId },
			data: { isActivo: true, deletedAt: new Date() },
		});
		expect(await estado("/api/tareas", token)).toBe(401);
	});

	it("no debería ver ni revocar los tokens de otro usuario", async () => {
		const { id, token } = await crearToken();
		await crearUsuario("zoe@x.com", "USUARIO");
		const jwtZoe = await login("zoe@x.com");

		expect(await (await api(RUTA, { token: jwtZoe })).json()).toEqual([]);
		expect(
			(await api(`${RUTA}/${id}`, { method: "DELETE", token: jwtZoe })).status,
		).toBe(404);
		expect(await estado("/api/tareas", token)).toBe(200);
	});

	it("un token personal no debería gestionar tokens", async () => {
		const { id, token } = await crearToken();

		expect(await estado(RUTA, token)).toBe(403);
		expect(
			(await api(RUTA, { method: "POST", token, body: { nombre: "Otro" } }))
				.status,
		).toBe(403);
		expect(
			(await api(`${RUTA}/${id}`, { method: "DELETE", token })).status,
		).toBe(403);
	});

	it("no debería acceder a los datos de otra organización", async () => {
		const json = async (ruta: string, token: string, body: unknown) =>
			(await (await api(ruta, { method: "POST", token, body })).json()) as {
				id: number;
			};
		const color = "#6366f1";
		const org = await json("/api/organizaciones", jwt, {
			nombre: "Acme",
			color,
		});
		const acme = `/api/organizaciones/${org.id}`;
		const tarea = await json("/api/tareas", jwt, {
			titulo: "Interna",
			organizacionId: org.id,
		});
		await crearUsuario("zoe@x.com", "USUARIO");
		const { token: deZoe } = await crearToken(await login("zoe@x.com"));
		const { token: deAna } = await crearToken();

		// Control: el mismo tipo de token sí entra en su propia organización.
		expect(await estado(acme, deAna)).toBe(200);
		expect(await estado(`/api/tareas/${tarea.id}`, deAna)).toBe(200);

		for (const ruta of [
			acme,
			`${acme}/miembros`,
			`${acme}/equipos`,
			`${acme}/proyectos`,
			`/api/tareas/${tarea.id}`,
			`/api/tareas?organizacionId=${org.id}`,
		]) {
			expect([ruta, await estado(ruta, deZoe)]).toEqual([ruta, 404]);
		}
		expect(
			(
				await api(`/api/tareas/${tarea.id}`, {
					method: "PUT",
					token: deZoe,
					body: { estado: "completada" },
				})
			).status,
		).toBe(404);
	});

	it("debería registrar el origen del token en comentarios, outbox y actividad, distinguiéndolo de la sesión humana", async () => {
		await prisma.auditoria.deleteMany();
		await prisma.eventoOutbox.deleteMany();
		const { id: tokenId, token } = await crearToken(jwt, "Agente Dev");

		const tareaRes = await api("/api/tareas", {
			method: "POST",
			token,
			body: { titulo: "Tarea trazada" },
		});
		expect(tareaRes.status).toBe(201);
		const tarea = (await tareaRes.json()) as { id: number };

		const comHumano = await api(`/api/tareas/${tarea.id}/comentarios`, {
			method: "POST",
			token: jwt,
			body: { contenido: "Comentario desde la web" },
		});
		expect(comHumano.status).toBe(201);
		expect(await comHumano.json()).toMatchObject({
			tokenPersonalId: null,
			clienteNombre: null,
		});

		const comAgente = await api(`/api/tareas/${tarea.id}/comentarios`, {
			method: "POST",
			token,
			body: { contenido: "Comentario desde el agente" },
		});
		expect(comAgente.status).toBe(201);
		expect(await comAgente.json()).toMatchObject({
			tokenPersonalId: tokenId,
			clienteNombre: "Agente Dev",
		});

		await despacharEventos();

		const actividadRes = await api(`/api/tareas/${tarea.id}/actividad`, {
			token: jwt,
		});
		expect(actividadRes.status).toBe(200);
		const actividad = (await actividadRes.json()) as {
			datos: {
				evento: string;
				tokenPersonalId: number | null;
				clienteNombre: string | null;
			}[];
		};

		const creada = actividad.datos.find((e) => e.evento === "tarea.creada");
		expect(creada).toMatchObject({
			tokenPersonalId: tokenId,
			clienteNombre: "Agente Dev",
		});

		const comentariosActividad = actividad.datos.filter(
			(e) => e.evento === "tarea.comentada",
		);
		expect(comentariosActividad).toHaveLength(2);
		expect(
			comentariosActividad.some(
				(e) => e.tokenPersonalId === null && e.clienteNombre === null,
			),
		).toBe(true);
		expect(
			comentariosActividad.some(
				(e) =>
					e.tokenPersonalId === tokenId && e.clienteNombre === "Agente Dev",
			),
		).toBe(true);
	});

	it("debería aplicar los alcances granulares de releases, tickets, busqueda y metricas", async () => {
		const org = (await (
			await api("/api/organizaciones", {
				method: "POST",
				token: jwt,
				body: { nombre: "Org Alcances", color: "#6366f1" },
			})
		).json()) as { id: number };
		const proy = (await (
			await api(`/api/organizaciones/${org.id}/proyectos`, {
				method: "POST",
				token: jwt,
				body: { nombre: "App", integranteIds: [usuarioId] },
			})
		).json()) as { id: number };

		const { token: tokenReleases } = await crearToken(jwt, "CI Releases", [
			"releases:escribir",
		]);
		expect(
			await estado(
				`/api/organizaciones/${org.id}/proyectos/${proy.id}/releases`,
				tokenReleases,
			),
		).toBe(200);
		expect(await estado(`/api/organizaciones/${org.id}`, tokenReleases)).toBe(
			403,
		);
		expect(await estado("/api/tareas", tokenReleases)).toBe(403);

		const { token: tokenBusqueda } = await crearToken(jwt, "Buscador", [
			"busqueda:leer",
		]);
		expect(await estado("/api/busqueda?q=App", tokenBusqueda)).toBe(200);
		expect(await estado("/api/tareas", tokenBusqueda)).toBe(403);

		const { token: tokenMetricas } = await crearToken(jwt, "BI", [
			"metricas:leer",
		]);
		expect(await estado("/api/tareas/metricas", tokenMetricas)).toBe(200);
		expect(await estado("/api/tareas", tokenMetricas)).toBe(403);

		const { token: tokenTickets } = await crearToken(jwt, "Soporte", [
			"tickets:leer",
		]);
		expect(
			await estado(`/api/organizaciones/${org.id}/tickets`, tokenTickets),
		).toBe(200);
		expect(await estado(`/api/organizaciones/${org.id}`, tokenTickets)).toBe(
			403,
		);
	});
});
