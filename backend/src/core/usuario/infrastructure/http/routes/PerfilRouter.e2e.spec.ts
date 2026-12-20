import { beforeAll, describe, expect, it } from "bun:test";
import { api, crearUsuario, login, vaciarUsuarios } from "@/test/e2e";

describe("Perfil propio (e2e)", () => {
	let adminToken: string;
	let anaId: number;
	let anaToken: string;
	let tokenPersonal: string;

	beforeAll(async () => {
		await vaciarUsuarios();
		await crearUsuario("admin.perfil@e2e.dev", "ADMIN");
		const ana = await crearUsuario("ana.perfil@e2e.dev", "USUARIO");
		anaId = ana.id;
		adminToken = await login("admin.perfil@e2e.dev");
		anaToken = await login("ana.perfil@e2e.dev");

		const resToken = await api("/api/tokens-personales", {
			method: "POST",
			token: anaToken,
			body: { nombre: "Token prueba perfil" },
		});
		tokenPersonal = (await resToken.json()).token;
	});

	it("sin token → 401; con token personal → 403", async () => {
		expect((await api("/api/perfil")).status).toBe(401);
		expect((await api("/api/perfil", { token: tokenPersonal })).status).toBe(
			403,
		);
		expect(
			(
				await api("/api/perfil", {
					method: "PUT",
					token: tokenPersonal,
					body: { fechaNacimiento: "1996-02-29" },
				})
			).status,
		).toBe(403);
	});

	it("lee, actualiza, valida, mantiene privacidad y borra la fecha de nacimiento", async () => {
		const inicial = await api("/api/perfil", { token: anaToken });
		expect(inicial.status).toBe(200);
		expect(await inicial.json()).toEqual({ fechaNacimiento: null });

		// Fecha bisiesta válida: se devuelve tal cual como día civil
		const guardado = await api("/api/perfil", {
			method: "PUT",
			token: anaToken,
			body: { fechaNacimiento: "1996-02-29" },
		});
		expect(guardado.status).toBe(200);
		expect(await guardado.json()).toEqual({ fechaNacimiento: "1996-02-29" });

		const leido = await api("/api/perfil", { token: anaToken });
		expect(await leido.json()).toEqual({ fechaNacimiento: "1996-02-29" });

		// Rechaza anterior a 1900, futura e inexistente
		for (const invalida of ["1899-12-31", "2099-01-01", "2023-02-29"]) {
			const res = await api("/api/perfil", {
				method: "PUT",
				token: anaToken,
				body: { fechaNacimiento: invalida },
			});
			expect(res.status).toBe(400);
		}

		// Privacidad: ni administración ni listados exponen fechaNacimiento
		const detalleAdmin = await api(`/api/usuarios/${anaId}`, {
			token: adminToken,
		});
		expect(detalleAdmin.status).toBe(200);
		expect(await detalleAdmin.json()).not.toHaveProperty("fechaNacimiento");

		const listadoAdmin = await api("/api/usuarios?email=ana.perfil@", {
			token: adminToken,
		});
		expect(listadoAdmin.status).toBe(200);
		const pagina = await listadoAdmin.json();
		expect(pagina.datos[0]).not.toHaveProperty("fechaNacimiento");

		// Borrado
		const borrado = await api("/api/perfil", {
			method: "PUT",
			token: anaToken,
			body: { fechaNacimiento: null },
		});
		expect(borrado.status).toBe(200);
		expect(await borrado.json()).toEqual({ fechaNacimiento: null });
	});
});
