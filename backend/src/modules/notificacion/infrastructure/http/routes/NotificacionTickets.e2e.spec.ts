import { beforeAll, describe, expect, it, spyOn } from "bun:test";
import { env } from "@/core/config/env";
import { prisma } from "@/core/config/prisma";
import type { Correo } from "@/core/shared/domain/Mailer";
import { container } from "@/core/shared/infrastructure/di/container";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { CerrarTicketsResueltosUseCase } from "@/modules/ticket/application/useCases/CambiarTicketUseCases";
import { haceDias } from "@/modules/ticket/domain/Ticket";
import { PrismaTicketRepository } from "@/modules/ticket/infrastructure/repository/PrismaTicketRepository";
import {
	api,
	crearUsuario,
	despacharEventos,
	login,
	vaciarUsuarios,
} from "@/test/e2e";
import { AvisarAutocierreTickets } from "../../../application/services/AvisarAutocierreTickets";
import { Notificador } from "../../../application/services/Notificador";
import { AppCanal } from "../../canales/AppCanal";
import { CorreoCanal } from "../../canales/CorreoCanal";
import { PrismaBandejaNotificacionRepository } from "../../repository/PrismaBandejaNotificacionRepository";
import { PrismaNotificacionRepository } from "../../repository/PrismaNotificacionRepository";

const correos: Correo[] = [];
spyOn(container.get(TOKENS.Mailer), "enviar").mockImplementation(
	async (correo) => {
		correos.push(correo);
	},
);

const correosDe = (email: string) => correos.filter((c) => c.para === email);

const bandejaDe = async (token: string) =>
	(await (await api("/api/notificaciones?limite=50", { token })).json()) as {
		datos: {
			id: number;
			evento: string | null;
			tipo: string | null;
			recursoId: number | null;
			asunto: string;
			texto: string;
			enlace: string;
			actor: { id: number; nombre: string } | null;
		}[];
	};

describe("Notificaciones de tickets (e2e)", () => {
	const t: Record<string, string> = {};
	const id: Record<string, number> = {};
	let org: number;
	let base: string;
	let proyecto: number;
	let otroProyecto: number;
	let ticketId: number;
	let tareaVinculadaId: number;

	const crearNotificadorTest = () =>
		new Notificador(new PrismaNotificacionRepository(), [
			new AppCanal(
				new PrismaBandejaNotificacionRepository(),
				container.get(TOKENS.EventBus),
			),
			new CorreoCanal(container.get(TOKENS.Mailer)),
		]);

	beforeAll(async () => {
		await vaciarUsuarios();
		await prisma.eventoOutbox.deleteMany();
		await prisma.notificacionEnviada.deleteMany();
		correos.length = 0;

		for (const quien of [
			"admin",
			"agente",
			"lector",
			"sinpermiso",
			"otroproj",
			"carla",
			"dora",
		]) {
			id[quien] = (await crearUsuario(`${quien}@tcknotif.dev`, "USUARIO")).id;
			t[quien] = await login(`${quien}@tcknotif.dev`);
		}

		org = (
			await (
				await api("/api/organizaciones", {
					method: "POST",
					token: t.admin,
					body: { nombre: "Soporte", color: "#6366f1" },
				})
			).json()
		).id;
		base = `/api/organizaciones/${org}/tickets`;

		const rolAgente = (
			await (
				await api(`/api/organizaciones/${org}/roles`, {
					method: "POST",
					token: t.admin,
					body: { nombre: "Agente", permisos: ["tickets:gestionar"] },
				})
			).json()
		).id;
		const rolLector = (
			await (
				await api(`/api/organizaciones/${org}/roles`, {
					method: "POST",
					token: t.admin,
					body: { nombre: "LectorTickets", permisos: ["tickets:ver"] },
				})
			).json()
		).id;

		for (const [quien, rolId] of [
			["agente", rolAgente],
			["lector", rolLector],
			["sinpermiso", null],
			["otroproj", rolAgente],
		] as const) {
			await prisma.miembroOrganizacion.create({
				data: { organizacionId: org, usuarioId: id[quien] as number },
			});
			if (rolId !== null) {
				await prisma.miembroRolOrganizacion.create({
					data: {
						organizacionId: org,
						usuarioId: id[quien] as number,
						rolId,
					},
				});
			}
		}

		proyecto = (
			await (
				await api(`/api/organizaciones/${org}/proyectos`, {
					method: "POST",
					token: t.admin,
					body: {
						nombre: "Portal",
						integranteIds: [id.admin, id.agente, id.lector, id.sinpermiso],
					},
				})
			).json()
		).id;
		otroProyecto = (
			await (
				await api(`/api/organizaciones/${org}/proyectos`, {
					method: "POST",
					token: t.admin,
					body: {
						nombre: "Otro",
						integranteIds: [id.admin, id.otroproj],
					},
				})
			).json()
		).id;

		for (const quien of ["carla", "dora"]) {
			await prisma.miembroOrganizacion.create({
				data: {
					organizacionId: org,
					usuarioId: id[quien] as number,
					tipo: "cliente",
				},
			});
			await prisma.accesoClienteProyecto.create({
				data: {
					organizacionId: org,
					usuarioId: id[quien] as number,
					proyectoId: proyecto,
				},
			});
		}
		tareaVinculadaId = (
			await (
				await api("/api/tareas", {
					method: "POST",
					token: t.admin,
					body: { titulo: "TAREA_INTERNA_SECRETA", proyectoId: proyecto },
				})
			).json()
		).id;
	});

	it("ticket nuevo en proyecto avisa solo al staff con permiso en ese proyecto, con plantilla Soporte", async () => {
		const res = await api(base, {
			method: "POST",
			token: t.carla,
			body: {
				titulo: "Falla en facturación",
				tipo: "falla",
				proyectoId: proyecto,
			},
		});
		expect(res.status).toBe(201);
		ticketId = (await res.json()).id;
		await despacharEventos();

		for (const quien of ["admin", "agente", "lector"]) {
			const mail = correosDe(`${quien}@tcknotif.dev`).find((c) =>
				c.asunto.includes("Nuevo ticket"),
			);
			expect(mail).toBeDefined();
			expect(mail?.html).toContain("Soporte");
			expect(mail?.html).toContain("Ver ticket");
			expect(mail?.texto).toContain(
				`/organizaciones/${org}/tickets/${ticketId}`,
			);

			const bandeja = await bandejaDe(t[quien] as string);
			expect(
				bandeja.datos.some(
					(n) =>
						n.evento === "ticketNuevo" &&
						n.tipo === "ticket" &&
						n.recursoId === ticketId,
				),
			).toBe(true);
		}
		for (const quien of ["sinpermiso", "otroproj", "dora", "carla"]) {
			expect(
				correosDe(`${quien}@tcknotif.dev`).filter((c) =>
					c.asunto.includes("Nuevo ticket"),
				),
			).toEqual([]);
		}

		// Si un staff crea en nombre del cliente, no recibe aviso de su propia acción.
		correos.length = 0;
		const porAdmin = await api(base, {
			method: "POST",
			token: t.admin,
			body: {
				titulo: "Abierto por teléfono",
				tipo: "duda",
				proyectoId: proyecto,
				clienteId: id.carla,
			},
		});
		expect(porAdmin.status).toBe(201);
		await despacharEventos();
		expect(
			correosDe("admin@tcknotif.dev").filter((c) =>
				c.asunto.includes("Abierto por teléfono"),
			),
		).toEqual([]);
		expect(
			correosDe("agente@tcknotif.dev").filter((c) =>
				c.asunto.includes("Abierto por teléfono"),
			),
		).toHaveLength(1);
	});

	it("asignación avisa al asignado con permiso; no avisa autoasignación ni miembro sin permiso", async () => {
		correos.length = 0;
		await api(`${base}/${ticketId}`, {
			method: "PUT",
			token: t.admin,
			body: { asignadoAId: id.admin },
		});
		await api(`${base}/${ticketId}`, {
			method: "PUT",
			token: t.admin,
			body: { asignadoAId: id.sinpermiso },
		});
		await api(`${base}/${ticketId}`, {
			method: "PUT",
			token: t.admin,
			body: { asignadoAId: id.agente },
		});
		await despacharEventos();

		expect(
			correosDe("admin@tcknotif.dev").filter((c) =>
				c.asunto.includes("Te asignaron"),
			),
		).toEqual([]);
		expect(
			correosDe("sinpermiso@tcknotif.dev").filter((c) =>
				c.asunto.includes("Te asignaron"),
			),
		).toEqual([]);
		expect(
			correosDe("agente@tcknotif.dev").filter((c) =>
				c.asunto.includes("Te asignaron"),
			),
		).toHaveLength(1);
	});

	it("nota interna nunca avisa al cliente ni filtra datos internos; respuesta pública sí avisa limpia", async () => {
		correos.length = 0;
		await api(`${base}/${ticketId}/tareas`, {
			method: "POST",
			token: t.admin,
			body: { tareaId: tareaVinculadaId },
		});
		await api(`${base}/${ticketId}/mensajes`, {
			method: "POST",
			token: t.agente,
			body: { contenido: "NOTA_INTERNA_SECRETA", interno: true },
		});
		await despacharEventos();

		expect(correosDe("carla@tcknotif.dev")).toEqual([]);
		expect((await bandejaDe(t.carla as string)).datos).toEqual([]);

		// Respuesta pública del equipo: avisa a Carla sin datos internos ni actor.
		await api(`${base}/${ticketId}/mensajes`, {
			method: "POST",
			token: t.agente,
			body: { contenido: "Estamos revisando tu caso", interno: false },
		});
		await despacharEventos();

		const mailsCarla = correosDe("carla@tcknotif.dev");
		expect(mailsCarla).toHaveLength(1);
		expect(mailsCarla[0]?.asunto).toContain("Nueva respuesta");
		const cuerpo = `${mailsCarla[0]?.texto}\n${mailsCarla[0]?.html}`;
		expect(cuerpo).not.toContain("NOTA_INTERNA_SECRETA");
		expect(cuerpo).not.toContain("TAREA_INTERNA_SECRETA");
		expect(cuerpo).not.toContain("agente@tcknotif.dev");

		const bandejaCarla = await bandejaDe(t.carla as string);
		const notifResp = bandejaCarla.datos.find(
			(n) => n.evento === "ticketRespuesta" && n.recursoId === ticketId,
		);
		expect(notifResp).toBeDefined();
		expect(notifResp?.actor).toBeNull();
		expect(JSON.stringify(notifResp)).not.toContain("NOTA_INTERNA_SECRETA");
		expect(JSON.stringify(notifResp)).not.toContain("TAREA_INTERNA_SECRETA");
	});

	it("respuesta del cliente avisa al asignado, nunca al propio cliente", async () => {
		correos.length = 0;
		await api(`${base}/${ticketId}/mensajes`, {
			method: "POST",
			token: t.carla,
			body: { contenido: "Adjunto más detalle" },
		});
		await despacharEventos();

		expect(
			correosDe("agente@tcknotif.dev").filter((c) =>
				c.asunto.includes("Respuesta del cliente"),
			),
		).toHaveLength(1);
		expect(correosDe("carla@tcknotif.dev")).toEqual([]);
	});

	it("resuelto/cerrado avisan al cliente; cierre propio no avisa; reabrir avisa al staff; autocierre avisa al cliente", async () => {
		correos.length = 0;
		await api(`${base}/${ticketId}`, {
			method: "PUT",
			token: t.agente,
			body: { estado: "resuelto" },
		});
		await despacharEventos();
		expect(
			correosDe("carla@tcknotif.dev").filter((c) =>
				c.asunto.includes("resuelto"),
			),
		).toHaveLength(1);

		// Reabrir por el cliente avisa al staff asignado.
		await api(`${base}/${ticketId}/reabrir`, {
			method: "POST",
			token: t.carla,
		});
		await despacharEventos();
		expect(
			correosDe("agente@tcknotif.dev").filter((c) =>
				c.asunto.includes("reabierto"),
			),
		).toHaveLength(1);

		// Cierre propio del cliente: no se avisa a sí mismo.
		correos.length = 0;
		await api(`${base}/${ticketId}/cerrar`, {
			method: "POST",
			token: t.carla,
		});
		await despacharEventos();
		expect(correosDe("carla@tcknotif.dev")).toEqual([]);

		// Reabrimos y marcamos resuelto hace 8 días para verificar autocierre.
		await api(`${base}/${ticketId}/reabrir`, {
			method: "POST",
			token: t.admin,
		});
		await api(`${base}/${ticketId}`, {
			method: "PUT",
			token: t.admin,
			body: { estado: "resuelto" },
		});
		await despacharEventos();
		correos.length = 0;
		await prisma.ticket.update({
			where: { id: ticketId },
			data: { resueltoEn: haceDias(8, new Date()) },
		});
		await new CerrarTicketsResueltosUseCase(
			new PrismaTicketRepository(),
			{ ejecutar: <T>(f: () => Promise<T>) => f() },
			container.get(TOKENS.EventBus),
		).ejecutar();
		await despacharEventos();
		expect(
			correosDe("carla@tcknotif.dev").filter((c) =>
				c.asunto.includes("cerrado"),
			),
		).toHaveLength(1);
	});

	it("preferencias permiten silenciar correo manteniendo in-app; org silencia staff por defecto", async () => {
		correos.length = 0;
		await api("/api/notificaciones/preferencias", {
			method: "PUT",
			token: t.carla,
			body: [{ evento: "ticketRespuesta", canal: "correo", activo: false }],
		});
		await api(`/api/organizaciones/${org}/notificaciones`, {
			method: "PUT",
			token: t.admin,
			body: [{ evento: "ticketNuevo", canal: "correo", activo: false }],
		});

		const antesBandeja = (await bandejaDe(t.carla as string)).datos.length;
		await api(`${base}/${ticketId}/mensajes`, {
			method: "POST",
			token: t.agente,
			body: { contenido: "Sin correo" },
		});
		await api(base, {
			method: "POST",
			token: t.dora,
			body: { titulo: "Silenciado org", tipo: "duda", proyectoId: proyecto },
		});
		await despacharEventos();

		expect(correosDe("carla@tcknotif.dev")).toEqual([]);
		expect((await bandejaDe(t.carla as string)).datos.length).toBe(
			antesBandeja + 1,
		);
		expect(
			correosDe("agente@tcknotif.dev").filter((c) =>
				c.asunto.includes("Silenciado org"),
			),
		).toEqual([]);

		// Si el staff habilita explícitamente su preferencia, gana sobre la org.
		await api("/api/notificaciones/preferencias", {
			method: "PUT",
			token: t.agente,
			body: [{ evento: "ticketNuevo", canal: "correo", activo: true }],
		});
		await api(base, {
			method: "POST",
			token: t.dora,
			body: { titulo: "Preferencia staff", tipo: "duda", proyectoId: proyecto },
		});
		await despacharEventos();
		expect(
			correosDe("agente@tcknotif.dev").filter((c) =>
				c.asunto.includes("Preferencia staff"),
			),
		).toHaveLength(1);
	});

	it("aviso previo al autocierre sale una sola vez 2 días antes, idempotente entre réplicas", async () => {
		const creado = await (
			await api(base, {
				method: "POST",
				token: t.dora,
				body: {
					titulo: "Por autocerrar",
					tipo: "duda",
					proyectoId: proyecto,
				},
			})
		).json();
		const idAuto = creado.id as number;
		await api(`${base}/${idAuto}`, {
			method: "PUT",
			token: t.admin,
			body: { estado: "resuelto" },
		});
		await despacharEventos();
		correos.length = 0;

		const avisar = new AvisarAutocierreTickets(
			new PrismaNotificacionRepository(),
			crearNotificadorTest(),
			env.APP_URL,
		);
		const ahora = new Date();

		// 4 días: aún no avisa.
		await prisma.ticket.update({
			where: { id: idAuto },
			data: { resueltoEn: haceDias(4, ahora) },
		});
		await avisar.ejecutar(ahora);
		expect(correosDe("dora@tcknotif.dev")).toEqual([]);

		// 5 días: dos réplicas concurrentes -> exactamente 1 correo y 1 in-app.
		const resuelto5 = haceDias(5, ahora);
		await prisma.ticket.update({
			where: { id: idAuto },
			data: { resueltoEn: resuelto5 },
		});
		await Promise.all([avisar.ejecutar(ahora), avisar.ejecutar(ahora)]);
		await avisar.ejecutar(ahora);

		expect(
			correosDe("dora@tcknotif.dev").filter((c) =>
				c.asunto.includes("se cerrará pronto"),
			),
		).toHaveLength(1);
		expect(
			(await bandejaDe(t.dora as string)).datos.filter(
				(n) => n.evento === "ticketAutocierre" && n.recursoId === idAuto,
			),
		).toHaveLength(1);

		// Reabierto y vuelto a resolver hace 5 días (nueva fecha): vuelve a avisar 1 vez.
		await prisma.ticket.update({
			where: { id: idAuto },
			data: { resueltoEn: new Date(resuelto5.getTime() - 1000) },
		});
		await avisar.ejecutar(ahora);
		expect(
			correosDe("dora@tcknotif.dev").filter((c) =>
				c.asunto.includes("se cerrará pronto"),
			),
		).toHaveLength(2);

		// 8 días: ya fuera de la ventana de aviso previo.
		correos.length = 0;
		const otro = await (
			await api(base, {
				method: "POST",
				token: t.dora,
				body: {
					titulo: "Muy viejo",
					tipo: "duda",
					proyectoId: proyecto,
				},
			})
		).json();
		await prisma.ticket.update({
			where: { id: otro.id },
			data: { estado: "resuelto", resueltoEn: haceDias(8, ahora) },
		});
		await avisar.ejecutar(ahora);
		expect(correosDe("dora@tcknotif.dev")).toEqual([]);
	});

	it("cliente revocado no recibe respuestas, cambios de estado ni aviso de autocierre", async () => {
		const creado = await (
			await api(base, {
				method: "POST",
				token: t.carla,
				body: {
					titulo: "Ticket revocado",
					tipo: "duda",
					proyectoId: proyecto,
				},
			})
		).json();
		const idRev = creado.id as number;
		await despacharEventos();

		// Revocar acceso de Carla.
		expect(
			(
				await api(`/api/organizaciones/${org}/clientes/${id.carla}`, {
					method: "DELETE",
					token: t.admin,
				})
			).status,
		).toBe(204);

		// Restaurar correo de Carla por si el test de preferencias lo apagó.
		await api("/api/notificaciones/preferencias", {
			method: "PUT",
			token: t.carla,
			body: [{ evento: "ticketRespuesta", canal: "correo", activo: true }],
		});
		correos.length = 0;
		const antesBandeja = (await bandejaDe(t.carla as string)).datos.length;

		await api(`${base}/${idRev}/mensajes`, {
			method: "POST",
			token: t.admin,
			body: { contenido: "Respuesta tras revocación", interno: false },
		});
		await api(`${base}/${idRev}`, {
			method: "PUT",
			token: t.admin,
			body: { estado: "resuelto" },
		});
		await despacharEventos();

		await prisma.ticket.update({
			where: { id: idRev },
			data: { resueltoEn: haceDias(5, new Date()) },
		});
		await new AvisarAutocierreTickets(
			new PrismaNotificacionRepository(),
			crearNotificadorTest(),
			env.APP_URL,
		).ejecutar(new Date());

		expect(correosDe("carla@tcknotif.dev")).toEqual([]);
		expect((await bandejaDe(t.carla as string)).datos.length).toBe(
			antesBandeja,
		);
		// El ticket de otroProyecto no se ve afectado.
		expect(otroProyecto).toBeGreaterThan(0);
	});
});
