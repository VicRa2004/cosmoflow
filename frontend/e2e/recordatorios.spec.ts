import { expect, test } from "@playwright/test";
import { iniciarSesion } from "./helpers";

function fechaManana(): string {
	const d = new Date();
	d.setDate(d.getDate() + 1);
	const anio = d.getFullYear();
	const mes = String(d.getMonth() + 1).padStart(2, "0");
	const dia = String(d.getDate()).padStart(2, "0");
	return `${anio}-${mes}-${dia}`;
}

test.describe("Recordatorios", () => {
	test("crear, pausar, reactivar, filtrar y eliminar recordatorio", async ({
		page,
	}) => {
		const marca = Date.now();
		const titulo = `Recordatorio E2E ${marca}`;

		await iniciarSesion(page, "usuario@dev.com");
		await page.goto("/recordatorios");

		// 1. Crear recordatorio futuro para garantizar estado Activo.
		await page.getByRole("button", { name: "Nuevo recordatorio" }).click();
		const dialogo = page.getByRole("dialog");
		await dialogo.getByLabel("Título").fill(titulo);
		await dialogo.getByLabel("Fecha").fill(fechaManana());
		await dialogo.getByRole("button", { name: "Crear recordatorio" }).click();

		const tarjeta = page.locator("article", { hasText: titulo });
		await expect(tarjeta).toBeVisible();
		await expect(tarjeta.getByText("Activo", { exact: true })).toBeVisible();

		// 2. Pausar y verificar persistencia al recargar.
		await tarjeta.getByRole("button", { name: "Pausar" }).click();
		await expect(tarjeta.getByText("Pausado", { exact: true })).toBeVisible();
		await expect(
			tarjeta.getByRole("button", { name: "Activar" }),
		).toBeVisible();

		await page.reload();
		await expect(tarjeta.getByText("Pausado", { exact: true })).toBeVisible();
		await expect(
			tarjeta.getByRole("button", { name: "Activar" }),
		).toBeVisible();

		// 3. Reactivar y probar filtro por estado.
		await tarjeta.getByRole("button", { name: "Activar" }).click();
		await expect(tarjeta.getByText("Activo", { exact: true })).toBeVisible();
		await expect(tarjeta.getByRole("button", { name: "Pausar" })).toBeVisible();

		const filtroEstado = page.getByLabel("Filtrar por estado");
		await filtroEstado.selectOption("pausado");
		await expect(tarjeta).toHaveCount(0);

		await filtroEstado.selectOption("activo");
		await expect(tarjeta).toBeVisible();

		// 4. Eliminar con ConfirmDialog y verificar que desaparece tras recargar.
		await tarjeta.getByRole("button", { name: "Eliminar" }).click();
		const dialogoConfirm = page.getByRole("dialog");
		await expect(
			dialogoConfirm.getByRole("heading", {
				name: "¿Enviar recordatorio a la papelera?",
			}),
		).toBeVisible();
		await dialogoConfirm
			.getByRole("button", { name: "Enviar a la papelera" })
			.click();

		await expect(tarjeta).toHaveCount(0);

		await page.reload();
		await expect(tarjeta).toHaveCount(0);
	});
});
