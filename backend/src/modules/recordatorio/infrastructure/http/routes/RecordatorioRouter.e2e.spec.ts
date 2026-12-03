import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { container } from "@/core/shared/infrastructure/di/container";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { api, crearUsuario, despacharEventos, login } from "@/test/e2e";
import { DespacharRecordatorios } from "../../../application/services/DespacharRecordatorios";
import { PrismaRecordatorioRepository } from "../../repository/PrismaRecordatorioRepository";

const mananaIso = () =>
	new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

describe("Recordatorios (e2e)", () => {
	let adminOrg: { id: number };
	let miembroA: { id: number };
	let miembroB: { id: number };
	let tokenAdmin: string;
	let tokenA: string;
	let tokenB: string;
	let orgId: number;

	beforeAll(async () => {
		adminOrg = await crearUsuario("admin@rec.dev", "USUARIO");
		miembroA = await crearUsuario("ana@rec.dev", "USUARIO");
		miembroB = await crearUsuario("beto@rec.dev", "USUARIO");
		tokenAdmin = await login("admin@rec.dev");
		tokenA = await login("ana@rec.dev");
		tokenB = await login("beto@rec.dev");

		const org = await prisma.organizacion.create({
			data: {
				nombre: "Org Recordatorios",
				color: "#4f46e5",
				miembros: {
					create: [
						{ usuarioId: adminOrg.id, isAdmin: true },
						{ usuarioId: miembroA.id, isAdmin: false },
						{ usuarioId: miembroB.id, isAdmin: false },
					],
				},
			},
		});
		orgId = org.id;
	});

	it("CRUD personal, pausar/activar, papelera y restauración", async () => {
		const creadoRes = await api("/api/recordatorios", {
			method: "POST",
			token: tokenA,
			body: {
				titulo: "Pagar luz",
				descripcion: "Antes de mediodía",
				zonaHoraria: "UTC",
				fechaInicio: mananaIso(),
				horaLocal: "10:00",
				tipoRepeticion: "mensual",
			},
		});
		expect(creadoRes.status).toBe(201);
		const creado = await creadoRes.json();
		expect(creado).toMatchObject({
			titulo: "Pagar luz",
			estado: "activo",
			tipoRepeticion: "mensual",
			puedeEditar: true,
		});

		// Otro usuario no lo ve ni puede acceder.
		const listaB = await (
			await api("/api/recordatorios?ambito=personal", { token: tokenB })
		).json();
		expect(listaB.datos).toHaveLength(0);
		expect(
			(await api(`/api/recordatorios/${creado.id}`, { token: tokenB })).status,
		).toBe(404);

		// Pausar y activar.
		const pausadoRes = await api(`/api/recordatorios/${creado.id}/pausar`, {
			method: "POST",
			token: tokenA,
		});
		expect(pausadoRes.status).toBe(200);
		expect((await pausadoRes.json()).estado).toBe("pausado");

		const activadoRes = await api(`/api/recordatorios/${creado.id}/activar`, {
			method: "POST",
			token: tokenA,
		});
		expect(activadoRes.status).toBe(200);
		const activado = await activadoRes.json();
		expect(activado.estado).toBe("activo");
		expect(activado.proximaOcurrencia).not.toBeNull();

		// Borrar -> papelera -> restaurar -> borrar definitivo.
		expect(
			(
				await api(`/api/recordatorios/${creado.id}`, {
					method: "DELETE",
					token: tokenA,
				})
			).status,
		).toBe(204);

		const papelera = await (
			await api("/api/recordatorios/papelera", { token: tokenA })
		).json();
		expect(papelera.datos.map((r: { id: number }) => r.id)).toContain(
			creado.id,
		);

		expect(
			(
				await api(`/api/recordatorios/papelera/${creado.id}/restaurar`, {
					method: "POST",
					token: tokenA,
				})
			).status,
		).toBe(204);

		const trasRestaurar = await api(`/api/recordatorios/${creado.id}`, {
			token: tokenA,
		});
		expect(trasRestaurar.status).toBe(200);

		await api(`/api/recordatorios/${creado.id}`, {
			method: "DELETE",
			token: tokenA,
		});
		expect(
			(
				await api(`/api/recordatorios/papelera/${creado.id}`, {
					method: "DELETE",
					token: tokenA,
				})
			).status,
		).toBe(204);
	});

	it("organización: miembro crea, visibilidad por destinatario, y solo creador o admin editan/borran", async () => {
		// Ana (no admin) crea para sí misma y admin (no incluye a Beto).
		const res = await api("/api/recordatorios", {
			method: "POST",
			token: tokenA,
			body: {
				titulo: "Renovar certificado",
				organizacionId: orgId,
				paraTodos: false,
				destinatarioIds: [miembroA.id],
				zonaHoraria: "UTC",
				fechaInicio: mananaIso(),
				horaLocal: "12:00",
				tipoRepeticion: "una_vez",
			},
		});
		expect(res.status).toBe(201);
		const rec = await res.json();

		// Beto no es destinatario, creador ni admin: no lo ve.
		const listaB = await (
			await api(`/api/recordatorios?organizacionId=${orgId}`, {
				token: tokenB,
			})
		).json();
		expect(listaB.datos.some((r: { id: number }) => r.id === rec.id)).toBe(
			false,
		);
		expect(
			(await api(`/api/recordatorios/${rec.id}`, { token: tokenB })).status,
		).toBe(404);

		// Admin sí lo ve (con puedeEditar = true) aunque no sea destinatario.
		const listaAdmin = await (
			await api(`/api/recordatorios?organizacionId=${orgId}`, {
				token: tokenAdmin,
			})
		).json();
		const vistoAdmin = listaAdmin.datos.find(
			(r: { id: number }) => r.id === rec.id,
		);
		expect(vistoAdmin).toBeDefined();
		expect(vistoAdmin.puedeEditar).toBe(true);

		// Admin edita y agrega a Beto como destinatario.
		const editAdmin = await api(`/api/recordatorios/${rec.id}`, {
			method: "PUT",
			token: tokenAdmin,
			body: { destinatarioIds: [miembroA.id, miembroB.id] },
		});
		expect(editAdmin.status).toBe(200);

		// Ahora Beto lo ve (con puedeEditar = false) y no puede editarlo ni borrarlo (403).
		const detalleB = await api(`/api/recordatorios/${rec.id}`, {
			token: tokenB,
		});
		expect(detalleB.status).toBe(200);
		expect((await detalleB.json()).puedeEditar).toBe(false);

		expect(
			(
				await api(`/api/recordatorios/${rec.id}`, {
					method: "PUT",
					token: tokenB,
					body: { titulo: "Intento" },
				})
			).status,
		).toBe(403);
		expect(
			(
				await api(`/api/recordatorios/${rec.id}/pausar`, {
					method: "POST",
					token: tokenB,
				})
			).status,
		).toBe(403);
		expect(
			(
				await api(`/api/recordatorios/${rec.id}`, {
					method: "DELETE",
					token: tokenB,
				})
			).status,
		).toBe(403);
	});

	it("despacha recordatorio vencido, envía notificación in-app al destinatario y marca terminado si es una_vez", async () => {
		const res = await api("/api/recordatorios", {
			method: "POST",
			token: tokenA,
			body: {
				titulo: "Llamar al contador",
				descripcion: "Enviar facturas del mes",
				organizacionId: orgId,
				paraTodos: false,
				destinatarioIds: [miembroB.id],
				zonaHoraria: "UTC",
				fechaInicio: mananaIso(),
				horaLocal: "15:00",
				tipoRepeticion: "una_vez",
			},
		});
		expect(res.status).toBe(201);
		const rec = await res.json();
		const disparo = new Date(Date.parse(rec.proximaOcurrencia) + 1000);

		const despachar = new DespacharRecordatorios(
			new PrismaRecordatorioRepository(),
			container.get(TOKENS.UnitOfWork),
			container.get(TOKENS.EventBus),
		);
		const enviados = await despachar.ejecutar(disparo);
		expect(enviados).toBeGreaterThanOrEqual(1);
		await despacharEventos();

		// El recordatorio pasó a terminado.
		const tras = await (
			await api(`/api/recordatorios/${rec.id}`, { token: tokenA })
		).json();
		expect(tras.estado).toBe("terminado");
		expect(tras.proximaOcurrencia).toBeNull();
		expect(tras.ocurrenciasEnviadas).toBe(1);

		// Beto recibió notificación en la app; Ana (creadora no destinataria) no.
		const notifB = await (
			await api("/api/notificaciones", { token: tokenB })
		).json();
		expect(
			notifB.datos.some(
				(n: { tipo: string | null; recursoId: number | null }) =>
					n.tipo === "recordatorio" && n.recursoId === rec.id,
			),
		).toBe(true);

		const notifA = await (
			await api("/api/notificaciones", { token: tokenA })
		).json();
		expect(
			notifA.datos.some(
				(n: { tipo: string | null; recursoId: number | null }) =>
					n.tipo === "recordatorio" && n.recursoId === rec.id,
			),
		).toBe(false);
	});
});
