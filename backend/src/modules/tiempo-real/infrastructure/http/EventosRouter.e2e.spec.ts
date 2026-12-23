import { beforeAll, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { api, crearUsuario, despacharEventos, login } from "@/test/e2e";

/** Lee el stream hasta ver un evento `cambio` o hasta `ms`; devuelve sus datos o null. */
async function siguienteCambio(res: Response, ms = 1500) {
	const lector = res.body?.getReader();
	if (!lector) throw new Error("sin cuerpo");
	const decoder = new TextDecoder();
	let texto = "";
	const limite = Date.now() + ms;
	try {
		while (Date.now() < limite) {
			const trozo = await Promise.race([
				lector.read(),
				Bun.sleep(limite - Date.now()).then(() => null),
			]);
			if (!trozo || trozo.done) break;
			texto += decoder.decode(trozo.value);
			const m = texto.match(/event: cambio\ndata: (.+)\n/);
			if (m?.[1]) return JSON.parse(m[1]);
		}
		return null;
	} finally {
		await lector.cancel();
	}
}

// Emails propios y sin vaciar: otros e2e vacían los usuarios al empezar.
describe("Tiempo real por SSE (e2e)", () => {
	let ana: string;
	let anaId: number;
	let beto: string;
	let betoId: number;

	beforeAll(async () => {
		anaId = (await crearUsuario("ana@tiempo-real.dev", "USUARIO")).id;
		betoId = (await crearUsuario("beto@tiempo-real.dev", "USUARIO")).id;
		ana = await login("ana@tiempo-real.dev");
		beto = await login("beto@tiempo-real.dev");
	});

	it("exige sesión", async () => {
		expect((await api("/api/eventos")).status).toBe(401);
	});

	it("avisa al dueño de una tarea personal y no a otro usuario", async () => {
		const deAna = await api("/api/eventos", { token: ana });
		const deBeto = await api("/api/eventos", { token: beto });
		expect(deAna.headers.get("content-type")).toContain("text/event-stream");

		await api("/api/tareas", {
			method: "POST",
			token: ana,
			body: { titulo: "Avisar en vivo" },
		});
		await despacharEventos();

		const [cambioAna, cambioBeto] = await Promise.all([
			siguienteCambio(deAna),
			siguienteCambio(deBeto, 300),
		]);
		expect(cambioAna).toEqual({ recurso: "tareas" });
		expect(cambioBeto).toBeNull();
	});

	it("en una organización avisa a todos sus miembros", async () => {
		const org = await (
			await api("/api/organizaciones", {
				method: "POST",
				token: ana,
				body: { nombre: "Vivo", color: "#6366f1" },
			})
		).json();
		await prisma.miembroOrganizacion.create({
			data: { organizacionId: org.id, usuarioId: betoId },
		});
		const deBeto = await api("/api/eventos", { token: beto });

		await api("/api/tareas", {
			method: "POST",
			token: ana,
			body: { titulo: "Del equipo", organizacionId: org.id },
		});
		await despacharEventos();

		expect(await siguienteCambio(deBeto)).toEqual({ recurso: "tareas" });
	});

	it("en una organización no avisa a sus clientes de soporte", async () => {
		const org = await (
			await api("/api/organizaciones", {
				method: "POST",
				token: ana,
				body: { nombre: "Con cliente", color: "#6366f1" },
			})
		).json();
		await prisma.miembroOrganizacion.create({
			data: { organizacionId: org.id, usuarioId: betoId, tipo: "cliente" },
		});
		const deAna = await api("/api/eventos", { token: ana });
		const deBeto = await api("/api/eventos", { token: beto });

		await api("/api/tareas", {
			method: "POST",
			token: ana,
			body: { titulo: "Interna", organizacionId: org.id },
		});
		await despacharEventos();

		const [cambioAna, cambioBeto] = await Promise.all([
			siguienteCambio(deAna),
			siguienteCambio(deBeto, 300),
		]);
		expect(cambioAna).toEqual({ recurso: "tareas" });
		expect(cambioBeto).toBeNull();
	});

	it("notificaciones: avisa solo al dueño al crearse y marcarse leída", async () => {
		const org = await (
			await api("/api/organizaciones", {
				method: "POST",
				token: ana,
				body: { nombre: "Vivo Notif", color: "#6366f1" },
			})
		).json();
		await prisma.miembroOrganizacion.create({
			data: { organizacionId: org.id, usuarioId: betoId },
		});
		const deAna = await api("/api/eventos", { token: ana });
		const deBeto = await api("/api/eventos", { token: beto });

		await api("/api/tareas", {
			method: "POST",
			token: ana,
			body: {
				titulo: "Para Beto",
				organizacionId: org.id,
				responsableIds: [betoId],
			},
		});
		// 1º: entrega tarea.creada / tarea.responsablesAsignados (que crea la notificación).
		await despacharEventos();
		// 2º: entrega notificacion.creada (encolado por AppCanal en el outbox).
		await despacharEventos();

		const cambiosBeto: Array<{ recurso: string }> = [];
		const lector = deBeto.body?.getReader();
		if (!lector) throw new Error("sin cuerpo");
		const decoder = new TextDecoder();
		let texto = "";
		const limite = Date.now() + 2000;
		try {
			while (
				Date.now() < limite &&
				!cambiosBeto.some((c) => c.recurso === "notificaciones")
			) {
				const trozo = await Promise.race([
					lector.read(),
					Bun.sleep(limite - Date.now()).then(() => null),
				]);
				if (!trozo || trozo.done) break;
				texto += decoder.decode(trozo.value);
				const bloques = texto.split("\n\n");
				texto = bloques.pop() ?? "";
				for (const b of bloques) {
					const m = b.match(/event: cambio\ndata: (.+)/);
					if (m?.[1]) cambiosBeto.push(JSON.parse(m[1]));
				}
			}
		} finally {
			await lector.cancel();
		}
		expect(cambiosBeto).toContainEqual({ recurso: "tareas" });
		expect(cambiosBeto).toContainEqual({ recurso: "notificaciones" });

		// Ana recibe el de tareas, no una notificación de Beto.
		const cambiosAna: Array<{ recurso: string }> = [];
		const lectorAna = deAna.body?.getReader();
		if (!lectorAna) throw new Error("sin cuerpo");
		let textoAna = "";
		const limiteAna = Date.now() + 400;
		try {
			while (Date.now() < limiteAna) {
				const trozo = await Promise.race([
					lectorAna.read(),
					Bun.sleep(limiteAna - Date.now()).then(() => null),
				]);
				if (!trozo || trozo.done) break;
				textoAna += decoder.decode(trozo.value);
				const bloques = textoAna.split("\n\n");
				textoAna = bloques.pop() ?? "";
				for (const b of bloques) {
					const m = b.match(/event: cambio\ndata: (.+)/);
					if (m?.[1]) cambiosAna.push(JSON.parse(m[1]));
				}
			}
		} finally {
			await lectorAna.cancel();
		}
		expect(cambiosAna).toContainEqual({ recurso: "tareas" });
		expect(cambiosAna).not.toContainEqual({ recurso: "notificaciones" });

		const bandeja = await (
			await api("/api/notificaciones", { token: beto })
		).json();
		const notif = bandeja.datos[0];
		expect(notif).toBeTruthy();

		const deBeto2 = await api("/api/eventos", { token: beto });
		const deAna2 = await api("/api/eventos", { token: ana });
		await api(`/api/notificaciones/${notif.id}/leer`, {
			method: "PUT",
			token: beto,
		});
		await despacharEventos();

		expect(await siguienteCambio(deBeto2)).toEqual({
			recurso: "notificaciones",
		});
		expect(await siguienteCambio(deAna2, 300)).toBeNull();
	});

	it("notas: personal solo al dueño; compartida a miembros al crear, borrar y restaurar", async () => {
		const deAna = await api("/api/eventos", { token: ana });
		const deBeto = await api("/api/eventos", { token: beto });

		const notaPersonal = await (
			await api("/api/notas", {
				method: "POST",
				token: ana,
				body: { titulo: "Secreta", contenido: "hola" },
			})
		).json();
		await despacharEventos();

		expect(await siguienteCambio(deAna)).toEqual({ recurso: "notas" });
		expect(await siguienteCambio(deBeto, 300)).toBeNull();

		// Borrar y restaurar la personal.
		const deAnaBorrar = await api("/api/eventos", { token: ana });
		await api(`/api/notas/${notaPersonal.id}`, {
			method: "DELETE",
			token: ana,
		});
		await despacharEventos();
		expect(await siguienteCambio(deAnaBorrar)).toEqual({ recurso: "notas" });

		const deAnaRestaurar = await api("/api/eventos", { token: ana });
		await api(`/api/notas/papelera/${notaPersonal.id}/restaurar`, {
			method: "POST",
			token: ana,
		});
		await despacharEventos();
		expect(await siguienteCambio(deAnaRestaurar)).toEqual({ recurso: "notas" });

		// Compartida en proyecto.
		const org = await (
			await api("/api/organizaciones", {
				method: "POST",
				token: ana,
				body: { nombre: "Vivo Notas", color: "#6366f1" },
			})
		).json();
		await prisma.miembroOrganizacion.create({
			data: { organizacionId: org.id, usuarioId: betoId },
		});
		const proyectoRes = await api(`/api/organizaciones/${org.id}/proyectos`, {
			method: "POST",
			token: ana,
			body: { nombre: "Docs", integranteIds: [anaId, betoId] },
		});
		expect(proyectoRes.status).toBe(201);
		const proyecto = await proyectoRes.json();

		const deBetoOrg = await api("/api/eventos", { token: beto });
		await api("/api/notas", {
			method: "POST",
			token: ana,
			body: { titulo: "Compartida", proyectoId: proyecto.id },
		});
		await despacharEventos();
		expect(await siguienteCambio(deBetoOrg)).toEqual({ recurso: "notas" });
	});

	it("recordatorios: personal al dueño y compartido solo a destinatarios reales y admins", async () => {
		const carla = await crearUsuario("carla@tiempo-real.dev", "USUARIO");
		const tokenCarla = await login("carla@tiempo-real.dev");

		const deAna = await api("/api/eventos", { token: ana });
		const deBeto = await api("/api/eventos", { token: beto });

		await api("/api/recordatorios", {
			method: "POST",
			token: ana,
			body: {
				titulo: "Personal",
				fechaInicio: "2030-05-01",
				horaLocal: "09:00",
				zonaHoraria: "UTC",
			},
		});
		await despacharEventos();

		expect(await siguienteCambio(deAna)).toEqual({ recurso: "recordatorios" });
		expect(await siguienteCambio(deBeto, 300)).toBeNull();

		const org = await (
			await api("/api/organizaciones", {
				method: "POST",
				token: ana,
				body: { nombre: "Vivo Rec", color: "#6366f1" },
			})
		).json();
		await prisma.miembroOrganizacion.createMany({
			data: [
				{ organizacionId: org.id, usuarioId: betoId, isAdmin: false },
				{ organizacionId: org.id, usuarioId: carla.id, isAdmin: false },
			],
		});

		const deBetoRec = await api("/api/eventos", { token: beto });
		const deCarlaRec = await api("/api/eventos", { token: tokenCarla });
		await api("/api/recordatorios", {
			method: "POST",
			token: ana,
			body: {
				titulo: "Solo Beto",
				organizacionId: org.id,
				paraTodos: false,
				destinatarioIds: [betoId],
				fechaInicio: "2030-05-01",
				horaLocal: "10:00",
				zonaHoraria: "UTC",
			},
		});
		await despacharEventos();

		expect(await siguienteCambio(deBetoRec)).toEqual({
			recurso: "recordatorios",
		});
		expect(await siguienteCambio(deCarlaRec, 300)).toBeNull();
	});
});
