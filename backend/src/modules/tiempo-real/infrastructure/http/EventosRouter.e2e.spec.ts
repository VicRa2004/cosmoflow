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
	let beto: string;
	let betoId: number;

	beforeAll(async () => {
		await crearUsuario("ana@tiempo-real.dev", "USUARIO");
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
});
