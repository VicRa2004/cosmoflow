import { expect, test } from "@playwright/test";
import { iniciarSesion, leerUltimoTokenInvitacion } from "./helpers";

const EMAIL_ADMIN = "usuario@dev.com";
const EMAIL_INVITADO = "ejemplo2@demo.dev";

test.describe("Organizaciones, invitaciones, equipos, proyectos y permisos", () => {
	test("flujo completo de administración y restricciones de miembro normal", async ({
		page,
		browser,
	}) => {
		test.setTimeout(90_000);

		const marca = Date.now();
		const nombreOrg = `Org E2E ${marca}`;
		const nombreEquipo = `Equipo E2E ${marca}`;
		const nombreProyecto = `Proyecto E2E ${marca}`;

		// 1. Login como administrador y creación de organización.
		await iniciarSesion(page, EMAIL_ADMIN);
		await page.goto("/organizaciones");
		await page.getByRole("button", { name: "Nueva" }).click();

		const dialogoOrg = page.getByRole("dialog");
		await dialogoOrg.getByLabel("Nombre").fill(nombreOrg);
		await dialogoOrg.getByRole("button", { name: "Crear" }).click();

		await expect(page).toHaveURL(/\/organizaciones\/(\d+)$/);
		const matchOrg = page.url().match(/\/organizaciones\/(\d+)$/);
		if (!matchOrg?.[1]) {
			throw new Error(
				`No se pudo extraer el id de organización: ${page.url()}`,
			);
		}
		const orgId = matchOrg[1];

		await expect(
			page.getByRole("heading", { name: nombreOrg, exact: true }),
		).toBeVisible();
		await expect(
			page.locator("main").getByText("Administrador", { exact: true }),
		).toBeVisible();

		// 2. Verificar secciones de navegación y pestañas de Ajustes como administrador.
		const navSecciones = page.getByRole("navigation", {
			name: "Secciones de la organización",
		});
		for (const seccion of [
			"Resumen",
			"Proyectos",
			"Equipos",
			"Notas",
			"Tareas",
			"Métricas",
			"Miembros",
			"Ajustes",
		]) {
			await expect(
				navSecciones.getByRole("link", { name: seccion, exact: true }),
			).toBeVisible();
		}

		await navSecciones
			.getByRole("link", { name: "Ajustes", exact: true })
			.click();
		const navAjustes = page.getByRole("navigation", {
			name: "Ajustes de la organización",
		});
		for (const pestana of ["General", "Roles", "Tags", "Plantillas"]) {
			await expect(
				navAjustes.getByRole("link", { name: pestana, exact: true }),
			).toBeVisible();
		}

		// 3. Invitar a ejemplo2@demo.dev y leer el token emitido al log de correos.
		await page.goto(`/organizaciones/${orgId}/miembros`);
		await page.getByLabel("Email a invitar").fill(EMAIL_INVITADO);
		await page.getByRole("button", { name: "Invitar" }).click();

		await expect(
			page.getByRole("button", {
				name: `Cancelar la invitación de ${EMAIL_INVITADO}`,
			}),
		).toBeVisible();

		const token = await leerUltimoTokenInvitacion(EMAIL_INVITADO);

		// 4. En otro contexto de navegador, ejemplo2@demo.dev acepta la invitación.
		const contextoMiembro = await browser.newContext();
		try {
			const pageMiembro = await contextoMiembro.newPage();
			await iniciarSesion(pageMiembro, EMAIL_INVITADO);
			await pageMiembro.goto(`/invitacion?token=${token}`);

			await expect(
				pageMiembro.getByText(`Te han invitado a «${nombreOrg}»`),
			).toBeVisible();
			await expect(
				pageMiembro.locator("main").getByText(EMAIL_INVITADO),
			).toBeVisible();

			await pageMiembro.getByRole("button", { name: "Aceptar" }).click();
			await expect(pageMiembro).toHaveURL(
				new RegExp(`/organizaciones/${orgId}$`),
			);

			// 5. Como admin, leer nombres reales de los miembros y crear equipo con ambos.
			await page.reload();
			const filaAdmin = page.locator("li", { hasText: EMAIL_ADMIN });
			const filaInvitado = page.locator("li", { hasText: EMAIL_INVITADO });
			await expect(filaAdmin).toBeVisible();
			await expect(filaInvitado).toBeVisible();

			const textoAdmin =
				(await filaAdmin.locator("p").first().textContent()) ?? "";
			const nombreAdmin = textoAdmin.replace(/\s*\(tú\)\s*$/, "").trim();
			const nombreInvitado = (
				(await filaInvitado.locator("p").first().textContent()) ?? ""
			).trim();
			expect(nombreAdmin.length).toBeGreaterThan(0);
			expect(nombreInvitado.length).toBeGreaterThan(0);

			await page.goto(`/organizaciones/${orgId}/equipos`);
			await page.getByRole("button", { name: "Nuevo equipo" }).click();

			const dialogoEquipo = page.getByRole("dialog");
			await dialogoEquipo.getByLabel("Nombre").fill(nombreEquipo);
			const grupoMiembros = dialogoEquipo.getByRole("group", {
				name: "Miembros (al menos 2)",
			});
			await grupoMiembros.getByLabel(nombreAdmin, { exact: true }).check();
			await grupoMiembros.getByLabel(nombreInvitado, { exact: true }).check();
			await dialogoEquipo.getByRole("button", { name: "Crear equipo" }).click();

			const enlaceEquipo = page.getByRole("link", {
				name: new RegExp(nombreEquipo),
			});
			await expect(enlaceEquipo).toBeVisible();
			await enlaceEquipo.click();

			await expect(page).toHaveURL(
				new RegExp(`/organizaciones/${orgId}/equipos/\\d+$`),
			);
			await expect(page.getByText("Miembros (2)")).toBeVisible();
			await expect(
				page.getByRole("button", { name: "Editar", exact: true }),
			).toBeVisible();
			await expect(
				page.getByRole("button", { name: "Eliminar", exact: true }),
			).toBeVisible();

			// 6. Crear proyecto asociado al equipo y comprobar vistas de tareas.
			await page.goto(`/organizaciones/${orgId}/proyectos`);
			await page.getByRole("button", { name: "Nuevo proyecto" }).click();

			const dialogoProyecto = page.getByRole("dialog");
			await dialogoProyecto.getByLabel("Nombre").fill(nombreProyecto);
			const grupoEquipos = dialogoProyecto.getByRole("group", {
				name: "Equipos",
			});
			await grupoEquipos.getByLabel(nombreEquipo, { exact: true }).check();
			await dialogoProyecto
				.getByRole("button", { name: "Crear proyecto" })
				.click();

			const enlaceProyecto = page.getByRole("link", {
				name: nombreProyecto,
				exact: true,
			});
			await expect(enlaceProyecto).toBeVisible();
			await enlaceProyecto.click();

			await expect(page).toHaveURL(
				new RegExp(`/organizaciones/${orgId}/proyectos/\\d+`),
			);
			const navVistas = page.getByRole("navigation", {
				name: "Vista de las tareas",
			});
			for (const vista of [
				"Lista",
				"Tablero",
				"Calendario",
				"Línea de tiempo",
			]) {
				await expect(
					navVistas.getByRole("link", { name: vista, exact: true }),
				).toBeVisible();
			}

			// 7. Como miembro normal, verificar badge y restricciones de permisos.
			await pageMiembro.goto(`/organizaciones/${orgId}`);
			await expect(
				pageMiembro.locator("main").getByText("Miembro", { exact: true }),
			).toBeVisible();

			await pageMiembro.goto(`/organizaciones/${orgId}/equipos`);
			await expect(pageMiembro.getByText(nombreEquipo)).toBeVisible();
			await expect(
				pageMiembro.getByRole("button", { name: "Nuevo equipo" }),
			).toHaveCount(0);

			await pageMiembro.goto(`/organizaciones/${orgId}/proyectos`);
			await expect(pageMiembro.getByText(nombreProyecto)).toBeVisible();
			await expect(
				pageMiembro.getByRole("button", { name: "Nuevo proyecto" }),
			).toHaveCount(0);
			await expect(
				pageMiembro.getByRole("button", {
					name: `Editar el proyecto ${nombreProyecto}`,
				}),
			).toHaveCount(0);
			await expect(
				pageMiembro.getByRole("button", {
					name: `Eliminar el proyecto ${nombreProyecto}`,
				}),
			).toHaveCount(0);

			await pageMiembro.goto(`/organizaciones/${orgId}/miembros`);
			await expect(
				pageMiembro.locator("main").getByText(EMAIL_INVITADO),
			).toBeVisible();
			await expect(
				pageMiembro.getByRole("button", { name: "Invitar" }),
			).toHaveCount(0);
			await expect(
				pageMiembro.getByRole("button", { name: "Salir" }),
			).toBeVisible();

			const navSeccionesMiembro = pageMiembro.getByRole("navigation", {
				name: "Secciones de la organización",
			});
			await navSeccionesMiembro
				.getByRole("link", { name: "Ajustes", exact: true })
				.click();
			const navAjustesMiembro = pageMiembro.getByRole("navigation", {
				name: "Ajustes de la organización",
			});
			await expect(
				navAjustesMiembro.getByRole("link", { name: "Tags", exact: true }),
			).toBeVisible();
			await expect(
				navAjustesMiembro.getByRole("link", {
					name: "Plantillas",
					exact: true,
				}),
			).toBeVisible();
			await expect(
				navAjustesMiembro.getByRole("link", { name: "General", exact: true }),
			).toHaveCount(0);
			await expect(
				navAjustesMiembro.getByRole("link", { name: "Roles", exact: true }),
			).toHaveCount(0);

			await pageMiembro.goto(`/organizaciones/${orgId}/ajustes`);
			await expect(
				pageMiembro.getByText("No tienes acceso a esta sección"),
			).toBeVisible();

			await pageMiembro.goto(`/organizaciones/${orgId}/roles`);
			await expect(
				pageMiembro.getByText("No tienes acceso a esta sección"),
			).toBeVisible();
		} finally {
			await contextoMiembro.close();
		}
	});
});
