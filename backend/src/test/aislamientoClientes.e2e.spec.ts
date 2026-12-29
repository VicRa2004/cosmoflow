import { beforeAll, describe, expect, it, spyOn } from "bun:test";
import { openApiConfig } from "@/core/config/openapi";
import { prisma } from "@/core/config/prisma";
import type { Correo } from "@/core/shared/domain/Mailer";
import { container } from "@/core/shared/infrastructure/di/container";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { app } from "@/core/shared/infrastructure/http/server";
import { PrismaDestinatariosRepository } from "@/modules/tiempo-real/infrastructure/repository/PrismaDestinatariosRepository";
import {
	api as apiBase,
	crearUsuario,
	login,
	vaciarUsuarios,
} from "@/test/e2e";

// IP propia: sus invitaciones no gastan el cupo de correos (por IP) de los demás e2e.
const api: typeof apiBase = (ruta, init = {}) =>
	apiBase(ruta, { ip: "10.98.0.1", ...init });

const correos: Correo[] = [];
spyOn(container.get(TOKENS.Mailer), "enviar").mockImplementation(
	async (correo) => {
		correos.push(correo);
	},
);
const ultimoToken = () =>
	correos.at(-1)?.texto.match(/token=([a-f0-9]{64})/)?.[1];

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);

function conArchivo(ruta: string, token: string, method = "POST") {
	const form = new FormData();
	form.append("archivo", new File([PNG], "a.png", { type: "image/png" }));
	return app.request(ruta, {
		method,
		headers: { Authorization: `Bearer ${token}` },
		body: form,
	});
}

type Peticion = [metodo: string, ruta: string, body?: unknown];

/**
 * ADR 0009: un cliente con acceso a un proyecto de Acme recibe lo mismo que
 * alguien de fuera. En Zeta, en cambio, es interno y todo sigue igual.
 */
describe("Aislamiento del cliente de soporte (e2e)", () => {
	const t: Record<string, string> = {};
	const id: Record<string, number> = {};
	/** Recursos de Acme. */
	const a: Record<string, number> = {};
	let zeta: number;
	let imagen: string;
	let o: string;

	const json = async (
		metodo: string,
		ruta: string,
		token: string,
		body?: unknown,
	) => {
		const res = await api(ruta, { method: metodo, token, body });
		expect([metodo, ruta, res.status < 300]).toEqual([metodo, ruta, true]);
		return res.status === 204 ? null : res.json();
	};
	const crear = async (ruta: string, body: unknown, token = t.ana) =>
		(await json("POST", ruta, token, body)).id as number;

	const invitarCliente = (
		email: string,
		proyectoIds: number[],
		quien = t.ana,
	) =>
		api(`${o}/clientes/invitaciones`, {
			method: "POST",
			token: quien,
			body: { email, proyectoIds },
		});
	const aceptar = (quien: string, token = ultimoToken()) =>
		api("/api/invitaciones/aceptar", {
			method: "POST",
			token: t[quien],
			body: { token },
		});

	/** `[metodo ruta, status]` de cada petición del cliente que no sea la esperada. */
	const fallos = async (peticiones: Peticion[], esperados: number[]) => {
		const malas: [string, number][] = [];
		for (const [metodo, ruta, body] of peticiones) {
			const res = await api(ruta, { method: metodo, token: t.carla, body });
			if (!esperados.includes(res.status)) {
				malas.push([`${metodo} ${ruta}`, res.status]);
			}
		}
		return malas;
	};

	beforeAll(async () => {
		await vaciarUsuarios();
		for (const quien of ["ana", "beto", "carla"]) {
			await crearUsuario(`${quien}@clientes.dev`, "USUARIO");
			t[quien] = await login(`${quien}@clientes.dev`);
		}
		const color = "#6366f1";
		a.org = await crear("/api/organizaciones", { nombre: "Acme", color });
		o = `/api/organizaciones/${a.org}`;
		await json("POST", `${o}/invitaciones`, t.ana, {
			email: "beto@clientes.dev",
		});
		expect((await aceptar("beto")).status).toBe(200);
		for (const m of await json("GET", `${o}/miembros`, t.ana)) {
			id[m.email.split("@")[0]] = m.usuarioId;
		}

		a.rol = await crear(`${o}/roles`, { nombre: "Lector", permisos: [] });
		a.tag = await crear(`${o}/tags`, { nombre: "interno" });
		a.equipo = await crear(`${o}/equipos`, {
			nombre: "Plataforma secreta",
			color,
			miembroIds: [id.ana, id.beto],
		});
		a.proyecto = await crear(`${o}/proyectos`, {
			nombre: "Portal secreto",
			equipoIds: [a.equipo],
		});
		a.tareaOrg = await crear("/api/tareas", {
			titulo: "secreto de org",
			organizacionId: a.org,
		});
		a.tareaEquipo = await crear("/api/tareas", {
			titulo: "secreto de equipo",
			equipoId: a.equipo,
		});
		a.tarea = await crear("/api/tareas", {
			titulo: "secreto de proyecto",
			proyectoId: a.proyecto,
		});
		a.comentario = await crear(`/api/tareas/${a.tarea}/comentarios`, {
			contenido: "hola",
		});
		a.archivo = (
			await (await conArchivo(`/api/tareas/${a.tarea}/archivos`, t.ana)).json()
		).id;
		a.tareaBorrada = await crear("/api/tareas", {
			titulo: "secreto borrado",
			proyectoId: a.proyecto,
		});
		await json("DELETE", `/api/tareas/${a.tareaBorrada}`, t.ana);
		a.carpeta = await crear("/api/carpetas", {
			nombre: "secreta",
			proyectoId: a.proyecto,
		});
		a.nota = await crear("/api/notas", {
			titulo: "secreto en acta",
			proyectoId: a.proyecto,
		});
		await json("PUT", `/api/notas/${a.nota}`, t.ana, { contenido: "v2" });
		a.version = (
			await json("GET", `/api/notas/${a.nota}/versiones`, t.ana)
		)[0].id;
		a.notaBorrada = await crear("/api/notas", {
			titulo: "secreto en nota borrada",
			proyectoId: a.proyecto,
		});
		await json("DELETE", `/api/notas/${a.notaBorrada}`, t.ana);
		a.plantilla = await crear(`${o}/plantillas`, {
			nombre: "Plantilla",
			titulo: "secreto",
		});
		const recordatorio = {
			titulo: "secreto recordado",
			organizacionId: a.org,
			paraTodos: true,
			fechaInicio: "2030-01-15",
			horaLocal: "09:00",
			zonaHoraria: "UTC",
			tipoRepeticion: "una_vez",
		};
		a.recordatorio = await crear("/api/recordatorios", recordatorio);
		a.recordatorioBorrado = await crear("/api/recordatorios", recordatorio);
		await json("DELETE", `/api/recordatorios/${a.recordatorioBorrado}`, t.ana);
		imagen = (
			await (
				await conArchivo(`/api/adjuntos?proyectoId=${a.proyecto}`, t.ana)
			).json()
		).url;
		a.release = await crear(`${o}/proyectos/${a.proyecto}/releases`, {
			version: "1.0.0",
		});
		a.artefacto = (
			await (
				await conArchivo(
					`${o}/proyectos/${a.proyecto}/releases/${a.release}/artefactos`,
					t.ana,
				)
			).json()
		).id;
		a.invitacion = await crear(`${o}/invitaciones`, {
			email: "pendiente@clientes.dev",
		});

		expect(
			(await invitarCliente("carla@clientes.dev", [a.proyecto])).status,
		).toBe(201);
		expect((await aceptar("carla")).status).toBe(200);
		id.carla = (await json("GET", `${o}/clientes`, t.ana))[0].usuarioId;
		a.invitacionCliente = (
			await (await invitarCliente("otro@clientes.dev", [a.proyecto])).json()
		).id;

		a.categoria = await crear(`${o}/categorias-ticket`, {
			nombre: "Facturación",
		});

		// Ticket ajeno a carla en su mismo proyecto, con nota interna, archivo y tarea.
		a.ticket = (
			await prisma.ticket.create({
				data: {
					organizacionId: a.org,
					numero: 900,
					proyectoId: a.proyecto,
					creadoPorId: id.ana,
					titulo: "secreto ajeno",
					tipo: "falla",
				},
			})
		).id;
		const ruta = `${o}/tickets/${a.ticket}`;
		a.nota_ticket = await crear(`${ruta}/mensajes`, {
			contenido: "secreto interno",
			interno: true,
		});
		a.archivoTicket = (
			await (
				await conArchivo(`${ruta}/archivos?mensajeId=${a.nota_ticket}`, t.ana)
			).json()
		).id;
		await json("POST", `${ruta}/tareas`, t.ana, { tareaId: a.tarea });

		zeta = await crear(
			"/api/organizaciones",
			{ nombre: "Zeta", color },
			t.carla,
		);
	});

	it("queda como cliente, con su proyecto y fuera de los miembros", async () => {
		expect(await json("GET", `${o}/clientes`, t.ana)).toMatchObject([
			{
				email: "carla@clientes.dev",
				proyectos: [{ id: a.proyecto, nombre: "Portal secreto" }],
			},
		]);
		const miembros = await json("GET", `${o}/miembros`, t.ana);
		expect(miembros.map((m: { email: string }) => m.email).sort()).toEqual([
			"ana@clientes.dev",
			"beto@clientes.dev",
		]);
		const suyas = await json("GET", "/api/organizaciones", t.carla);
		expect(suyas.datos.map((org: { id: number }) => org.id)).toEqual([zeta]);
	});

	/**
	 * Red de seguridad: recorre el OpenAPI, así que un endpoint nuevo con parámetros
	 * entra solo. Si uno debe responder 2xx a un cliente, justificarlo en `permitidas`.
	 */
	it("ninguna ruta con ids de Acme le responde 2xx", async () => {
		const permitidas: Record<string, string> = {
			"get /api/organizaciones/{id}/roles/catalogo":
				"constante igual para todas las organizaciones",
			"get /api/organizaciones/{organizacionId}/tickets":
				"sus propios tickets (se comprueba abajo que no salen los ajenos)",
		};
		const idDe = (ruta: string, nombre: string): number => {
			if (ruta.includes("/tickets/{id}")) {
				if (nombre === "id") return a.ticket as number;
				if (nombre === "archivoId") return a.archivoTicket as number;
				if (nombre === "tareaId") return a.tarea as number;
			}
			const porNombre: Record<string, number | undefined> = {
				organizacionId: a.org,
				proyectoId: a.proyecto,
				rolId: a.rol,
				artefactoId: a.artefacto,
				archivoId: a.archivo,
				comentarioId: a.comentario,
				versionId: a.version,
				usuarioId: ruta.includes("/clientes/") ? id.carla : id.beto,
				invitacionId: ruta.includes("/clientes/")
					? a.invitacionCliente
					: a.invitacion,
			};
			if (porNombre[nombre]) return porNombre[nombre];
			// `{id}`: el recurso del último segmento fijo anterior.
			const recurso = ruta.split("/{id}")[0];
			const porRecurso: [string, number][] = [
				["categorias-ticket", a.categoria],
				["releases", a.release],
				["tags", a.tag],
				["equipos", a.equipo],
				["proyectos", a.proyecto],
				["plantillas", a.plantilla],
				["organizaciones", a.org],
				["tareas/papelera", a.tareaBorrada],
				["tareas", a.tarea],
				["notas/papelera", a.notaBorrada],
				["notas", a.nota],
				["carpetas", a.carpeta],
				["recordatorios/papelera", a.recordatorioBorrado],
				["recordatorios", a.recordatorio],
				["adjuntos", Number(imagen.split("/").at(-1))],
			];
			return porRecurso.find(([r]) => recurso?.endsWith(r))?.[1] ?? id.ana;
		};
		const { paths = {} } = app.getOpenAPIDocument(openApiConfig);
		const accedidas: string[] = [];
		let probadas = 0;
		for (const [ruta, operaciones] of Object.entries(paths)) {
			if (!ruta.includes("{")) continue;
			const url = ruta.replace(/\{(\w+)\}/g, (_, nombre) =>
				String(idDe(ruta, nombre)),
			);
			for (const metodo of Object.keys(operaciones ?? {})) {
				if (permitidas[`${metodo} ${ruta}`]) continue;
				probadas++;
				const res = await api(url, {
					method: metodo.toUpperCase(),
					token: t.carla,
					body: metodo === "get" ? undefined : {},
				});
				if (res.status < 300) accedidas.push(`${metodo} ${url} ${res.status}`);
			}
		}
		expect(accedidas).toEqual([]);
		expect(probadas).toBeGreaterThan(80);
	});

	it("las escrituras con cuerpo válido responden 403/404", async () => {
		const color = "#6366f1";
		const p = `${o}/proyectos/${a.proyecto}`;
		const peticiones: Peticion[] = [
			["GET", "/api/usuarios"],
			["GET", o],
			["PUT", o, { nombre: "Tomada" }],
			["GET", `${o}/miembros`],
			["DELETE", `${o}/miembros/${id.beto}`],
			["DELETE", `${o}/miembros/${id.carla}`],
			["POST", `${o}/delegar`, { usuarioId: id.carla }],
			["GET", `${o}/invitaciones`],
			["POST", `${o}/invitaciones`, { email: "x@clientes.dev" }],
			["GET", `${o}/clientes`],
			[
				"POST",
				`${o}/clientes/invitaciones`,
				{ email: "x@clientes.dev", proyectoIds: [a.proyecto] },
			],
			[
				"PUT",
				`${o}/clientes/${id.carla}/proyectos`,
				{ proyectoIds: [a.proyecto] },
			],
			["GET", `${o}/categorias-ticket`],
			["POST", `${o}/categorias-ticket`, { nombre: "intrusa" }],
			["PUT", `${o}/categorias-ticket/${a.categoria}`, { nombre: "mía" }],
			["DELETE", `${o}/categorias-ticket/${a.categoria}`],
			["GET", `${o}/roles`],
			["POST", `${o}/roles`, { nombre: "Intruso", permisos: [] }],
			["PUT", `${o}/miembros/${id.carla}/roles`, { rolIds: [a.rol] }],
			["GET", `${o}/tags`],
			["POST", `${o}/tags`, { nombre: "intruso" }],
			["GET", `${o}/plantillas`],
			["POST", `${o}/plantillas`, { nombre: "x", titulo: "x" }],
			["GET", `${o}/notificaciones`],
			["GET", `${o}/equipos`],
			[
				"POST",
				`${o}/equipos`,
				{ nombre: "X", color, miembroIds: [id.carla, id.ana] },
			],
			["GET", `${o}/proyectos`],
			["POST", `${o}/proyectos`, { nombre: "X", integranteIds: [id.carla] }],
			["PUT", p, { nombre: "X" }],
			["GET", `${p}/releases`],
			["POST", `${p}/releases`, { version: "2.0.0" }],
			["GET", `/api/tareas?organizacionId=${a.org}`],
			["GET", `/api/tareas?equipoId=${a.equipo}`],
			["GET", `/api/tareas?proyectoId=${a.proyecto}`],
			["POST", "/api/tareas", { titulo: "x", organizacionId: a.org }],
			["POST", "/api/tareas", { titulo: "x", proyectoId: a.proyecto }],
			["PUT", `/api/tareas/${a.tarea}`, { titulo: "mía" }],
			["POST", `/api/tareas/${a.tarea}/comentarios`, { contenido: "x" }],
			["GET", `/api/notas?proyectoId=${a.proyecto}`],
			["POST", "/api/notas", { titulo: "x", proyectoId: a.proyecto }],
			["PUT", `/api/notas/${a.nota}`, { titulo: "mía" }],
			["GET", `/api/carpetas?proyectoId=${a.proyecto}`],
			["POST", "/api/carpetas", { nombre: "x", proyectoId: a.proyecto }],
			["GET", imagen],
			["GET", `/api/recordatorios/${a.recordatorio}`],
		];
		expect(await fallos(peticiones, [403, 404])).toEqual([]);
		for (const query of [
			`organizacionId=${a.org}`,
			`equipoId=${a.equipo}`,
			`proyectoId=${a.proyecto}`,
		]) {
			expect((await conArchivo(`/api/adjuntos?${query}`, t.carla)).status).toBe(
				404,
			);
		}
		expect(await json("GET", o, t.ana)).toMatchObject({ nombre: "Acme" });
	});

	it("sus accesos: solo ids, nombres y categorías; un interno, nada", async () => {
		expect(await json("GET", "/api/tickets/accesos", t.carla)).toEqual([
			{
				id: a.org,
				nombre: "Acme",
				proyectos: [{ id: a.proyecto, nombre: "Portal secreto" }],
				categorias: [{ id: a.categoria, nombre: "Facturación" }],
			},
		]);
		for (const quien of [t.ana, t.beto]) {
			expect(await json("GET", "/api/tickets/accesos", quien)).toEqual([]);
		}
	});

	it("de los tickets solo ve los suyos, sin notas, sus archivos ni tareas", async () => {
		const base = `${o}/tickets`;
		const ajeno = `${base}/${a.ticket}`;
		const imagenAjena = `/api/adjuntos/${a.archivoTicket}`;
		const propio = await crear(
			base,
			{ titulo: "No carga", tipo: "falla", proyectoId: a.proyecto },
			t.carla,
		);
		const suyo = `${base}/${propio}`;
		const nota = await crear(`${suyo}/mensajes`, {
			contenido: "secreto en mi ticket",
			interno: true,
		});
		const oculto = (
			await (
				await conArchivo(`${suyo}/archivos?mensajeId=${nota}`, t.ana)
			).json()
		).id;
		await json("POST", `${suyo}/tareas`, t.ana, { tareaId: a.tarea });

		for (const ruta of [base, suyo, `${suyo}/archivos`]) {
			const res = await api(ruta, { token: t.carla });
			expect([
				ruta,
				res.status,
				// El nombre de su proyecto («Portal secreto») sí le toca verlo.
				/secreto (ajeno|interno|en mi|de )/.test(await res.text()),
			]).toEqual([ruta, 200, false]);
		}
		expect((await json("GET", base, t.carla)).datos).toMatchObject([
			{ id: propio },
		]);
		const peticiones: Peticion[] = [
			["GET", ajeno],
			["GET", `${ajeno}/archivos`],
			["GET", `${ajeno}/archivos/${a.archivoTicket}`],
			["GET", `${suyo}/archivos/${a.archivoTicket}`],
			["GET", `${suyo}/archivos/${oculto}`],
			["DELETE", `${suyo}/archivos/${oculto}`],
			["GET", imagenAjena],
			["GET", `/api/adjuntos/${oculto}`],
			["GET", `/api/tareas/${a.tarea}/archivos/${oculto}`],
			["GET", `/api/organizaciones/${zeta}/tickets/${a.ticket}`],
			["POST", `${ajeno}/mensajes`, { contenido: "x" }],
			["POST", `${ajeno}/cerrar`],
			["POST", `${ajeno}/reabrir`],
			["POST", `${suyo}/mensajes`, { contenido: "x", interno: true }],
			["PUT", suyo, { estado: "resuelto" }],
			["POST", `${suyo}/tareas`, { tareaId: a.tarea }],
			["POST", `${suyo}/tareas/convertir`, {}],
			["DELETE", `${suyo}/tareas/${a.tarea}`],
			["POST", base, { titulo: "x", tipo: "duda", clienteId: id.ana }],
		];
		expect(await fallos(peticiones, [403, 404])).toEqual([]);
	});

	it("listados, búsqueda, métricas, papelera y tiempo real salen vacíos", async () => {
		for (const ruta of [
			"/api/tareas",
			"/api/tareas/pendientes",
			"/api/tareas/papelera",
			"/api/tareas/calendario?desde=2000-01-01&hasta=2000-01-31",
			"/api/tareas/actividad",
			"/api/tareas/estadisticas",
			"/api/tareas/metricas",
			"/api/notas",
			"/api/notas/indice",
			"/api/notas/papelera",
			"/api/carpetas",
			"/api/recordatorios",
			"/api/recordatorios/papelera",
			"/api/busqueda?q=secret",
			"/api/notificaciones",
			"/api/preferencias",
		]) {
			const res = await api(ruta, { token: t.carla });
			expect([ruta, (await res.text()).includes("secret")]).toEqual([
				ruta,
				false,
			]);
		}
		for (const ruta of [
			`/api/tareas/metricas?organizacionId=${a.org}`,
			`/api/tareas/actividad?organizacionId=${a.org}`,
			`/api/recordatorios?organizacionId=${a.org}`,
		]) {
			const res = await api(ruta, { token: t.carla });
			expect([ruta, (await res.text()).includes("secret")]).toEqual([
				ruta,
				false,
			]);
		}
		const destinatarios = new PrismaDestinatariosRepository();
		expect(await destinatarios.deOrganizacion(a.org)).not.toContain(id.carla);
		expect(await destinatarios.deTarea(a.tarea)).not.toContain(id.carla);
	});

	it("por MCP tampoco ve nada de Acme", async () => {
		const { token } = await json("POST", "/api/tokens-personales", t.carla, {
			nombre: "mcp",
		});
		const llamar = async (name: string, args = {}) => {
			const res = await app.request("/mcp", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
					"MCP-Protocol-Version": "2026-07-28",
					"Mcp-Method": "tools/call",
					"Mcp-Name": name,
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 1,
					method: "tools/call",
					params: {
						name,
						arguments: args,
						_meta: {
							"io.modelcontextprotocol/protocolVersion": "2026-07-28",
							"io.modelcontextprotocol/clientInfo": {
								name: "e2e",
								version: "1.0.0",
							},
							"io.modelcontextprotocol/clientCapabilities": {},
						},
					},
				}),
			});
			expect(res.status).toBe(200);
			return res.text();
		};
		for (const name of [
			"listar_organizaciones",
			"listar_proyectos",
			"listar_tareas",
		]) {
			const texto = await llamar(name, {
				...(name === "listar_proyectos" && { organizacionId: a.org }),
			});
			expect([name, /secret|Acme/.test(texto)]).toEqual([name, false]);
		}
	});

	it("no puede ser responsable, revisor, mencionado, integrante, admin ni destinatario", async () => {
		const tarea = (body: object) =>
			api("/api/tareas", {
				method: "POST",
				token: t.ana,
				body: { titulo: "x", organizacionId: a.org, ...body },
			});
		expect((await tarea({ responsableIds: [id.carla] })).status).toBe(400);
		expect(
			(await tarea({ contenido: `[@Carla](mencion:${id.carla})` })).status,
		).toBeLessThan(500);
		expect(
			await prisma.tareaMencion.count({ where: { usuarioId: id.carla } }),
		).toBe(0);
		const comoAna = async (metodo: string, ruta: string, body: unknown) =>
			(await api(ruta, { method: metodo, token: t.ana, body })).status;
		expect(
			await comoAna("POST", `${o}/proyectos`, {
				nombre: "y",
				integranteIds: [id.carla],
			}),
		).toBe(400);
		expect(
			await comoAna("POST", `${o}/equipos`, {
				nombre: "y",
				color: "#6366f1",
				miembroIds: [id.ana, id.carla],
			}),
		).toBe(400);
		expect(await comoAna("POST", `${o}/delegar`, { usuarioId: id.carla })).toBe(
			404,
		);
		expect(
			await comoAna("PUT", `${o}/miembros/${id.carla}/roles`, {
				rolIds: [a.rol],
			}),
		).toBe(404);
		expect(await comoAna("DELETE", `${o}/miembros/${id.carla}`, {})).toBe(404);
		expect(
			await comoAna("POST", "/api/recordatorios", {
				titulo: "r",
				organizacionId: a.org,
				destinatarioIds: [id.carla],
				fechaInicio: "2030-01-15",
				horaLocal: "09:00",
				zonaHoraria: "UTC",
				tipoRepeticion: "una_vez",
			}),
		).toBe(400);
		// La BD tampoco deja hacerlo admin.
		const hacerAdmin = async () =>
			await prisma.miembroOrganizacion.updateMany({
				where: { organizacionId: a.org, usuarioId: id.carla },
				data: { isAdmin: true },
			});
		await expect(hacerAdmin()).rejects.toThrow();
	});

	it("interno y cliente no se convierten ni comparten permiso de invitar", async () => {
		expect(
			(await invitarCliente("beto@clientes.dev", [a.proyecto])).status,
		).toBe(409);
		const interna = await api(`${o}/invitaciones`, {
			method: "POST",
			token: t.ana,
			body: { email: "carla@clientes.dev" },
		});
		expect(interna.status).toBe(409);
		expect((await invitarCliente("z@clientes.dev", [999999])).status).toBe(404);
		// Las de un tipo no existen para la ruta del otro.
		for (const ruta of [
			`${o}/invitaciones/${a.invitacionCliente}`,
			`${o}/clientes/invitaciones/${a.invitacion}`,
		]) {
			expect((await api(ruta, { method: "DELETE", token: t.ana })).status).toBe(
				404,
			);
		}
		expect(await json("GET", `${o}/invitaciones`, t.ana)).toHaveLength(1);
		expect(
			await json("GET", `${o}/clientes/invitaciones`, t.ana),
		).toMatchObject([
			{ email: "otro@clientes.dev", proyectoIds: [a.proyecto] },
		]);

		const rol = async (permisos: string[]) => {
			const rolId = await crear(`${o}/roles`, {
				nombre: permisos.join(),
				permisos,
			});
			await json("PUT", `${o}/miembros/${id.beto}/roles`, t.ana, {
				rolIds: [rolId],
			});
		};
		await rol(["miembros:invitar"]);
		expect(
			(await invitarCliente("y@clientes.dev", [a.proyecto], t.beto)).status,
		).toBe(403);
		await rol(["clientes:invitar"]);
		const sinPermiso = await api(`${o}/invitaciones`, {
			method: "POST",
			token: t.beto,
			body: { email: "y@clientes.dev" },
		});
		expect(sinPermiso.status).toBe(403);
		expect((await api(`${o}/clientes`, { token: t.beto })).status).toBe(200);

		// Los permisos de cliente no se pueden repartir en un rol.
		const conDeCliente = await api(`${o}/roles`, {
			method: "POST",
			token: t.ana,
			body: { nombre: "no", permisos: ["tickets:crear"] },
		});
		expect(conDeCliente.status).toBe(400);
	});

	it("al aceptar se ignora un proyecto borrado después de invitar", async () => {
		await crearUsuario("dora@clientes.dev", "USUARIO");
		t.dora = await login("dora@clientes.dev");
		const borrado = await crear(`${o}/proyectos`, {
			nombre: "Se borrará",
			equipoIds: [a.equipo],
		});
		expect(
			(await invitarCliente("dora@clientes.dev", [borrado, a.proyecto])).status,
		).toBe(201);
		await json("DELETE", `${o}/proyectos/${borrado}`, t.ana);

		expect((await aceptar("dora")).status).toBe(200);
		const clientes = await json("GET", `${o}/clientes`, t.ana);
		const dora = clientes.find(
			(c: { email: string }) => c.email === "dora@clientes.dev",
		);
		expect(dora.proyectos).toEqual([
			{ id: a.proyecto, nombre: "Portal secreto" },
		]);
		await json("DELETE", `${o}/clientes/${dora.usuarioId}`, t.ana);
	});

	it("en otra organización donde es interna sigue igual", async () => {
		await json("POST", "/api/tareas", t.carla, {
			titulo: "de Zeta",
			organizacionId: zeta,
		});
		expect(
			await json("GET", `/api/organizaciones/${zeta}/miembros`, t.carla),
		).toHaveLength(1);
	});

	it("revocar borra accesos y conserva sus tickets", async () => {
		const ticket = await prisma.ticket.create({
			data: {
				organizacionId: a.org,
				numero: 901,
				proyectoId: a.proyecto,
				creadoPorId: id.carla,
				titulo: "No carga",
				tipo: "falla",
			},
		});
		const exportados = await json("GET", "/api/cuenta/exportacion", t.carla);
		expect(exportados.tickets).toContainEqual(
			expect.objectContaining({ id: ticket.id }),
		);

		await json("DELETE", `${o}/clientes/${id.carla}`, t.ana);

		expect(await json("GET", `${o}/clientes`, t.ana)).toEqual([]);
		expect(
			await fallos(
				[
					["GET", `${o}/tickets`],
					["GET", `${o}/tickets/${ticket.id}`],
				],
				[404],
			),
		).toEqual([]);
		expect(
			await prisma.accesoClienteProyecto.count({
				where: { usuarioId: id.carla },
			}),
		).toBe(0);
		expect(
			await prisma.ticket.findUnique({ where: { id: ticket.id } }),
		).toMatchObject({ creadoPorId: id.carla });
		const otraVez = await api(`${o}/clientes/${id.carla}`, {
			method: "DELETE",
			token: t.ana,
		});
		expect(otraVez.status).toBe(404);
		// `revocar` no toca a los internos.
		const interno = await api(`${o}/clientes/${id.beto}`, {
			method: "DELETE",
			token: t.ana,
		});
		expect(interno.status).toBe(404);
	});
});
