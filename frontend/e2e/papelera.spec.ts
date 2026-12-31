import { expect, test } from "@playwright/test";
import {
	crearNotaPersonal,
	crearTareaPersonal,
	iniciarSesion,
} from "./helpers";

test.describe("Papelera", () => {
	test("enviar tarea y nota a la papelera y restaurarlas", async ({ page }) => {
		const marca = Date.now();
		const tituloTarea = `Tarea Papelera E2E ${marca}`;
		const tituloNota = `Nota Papelera E2E ${marca}`;

		await iniciarSesion(page, "usuario@dev.com");

		const tareaId = await crearTareaPersonal(page, tituloTarea);
		const notaId = await crearNotaPersonal(page, tituloNota);

		// 1. Enviar tarea a la papelera desde /tareas/$id.
		await page.goto(`/tareas/${tareaId}`);
		await page.getByRole("button", { name: "Más acciones" }).click();
		await page.getByRole("button", { name: "Eliminar", exact: true }).click();

		const dialogoTarea = page.getByRole("dialog");
		await expect(
			dialogoTarea.getByRole("heading", { name: "¿Eliminar tarea?" }),
		).toBeVisible();
		await dialogoTarea
			.getByRole("button", { name: "Eliminar", exact: true })
			.click();
		await expect(page).not.toHaveURL(new RegExp(`/tareas/${tareaId}$`));

		// 2. Enviar nota a la papelera desde /notas/$id.
		await page.goto(`/notas/${notaId}`);
		await expect(page.getByLabel("Título")).toHaveValue(tituloNota);
		await page.getByRole("button", { name: "Acciones de la nota" }).click();
		await page.getByRole("button", { name: "Eliminar", exact: true }).click();

		const dialogoNota = page.getByRole("dialog");
		await expect(
			dialogoNota.getByRole("heading", { name: "¿Eliminar nota?" }),
		).toBeVisible();
		await dialogoNota
			.getByRole("button", { name: "Eliminar", exact: true })
			.click();
		await expect(page).not.toHaveURL(new RegExp(`/notas/${notaId}(?:\\?|$)`));

		// 3. Ir a /papelera y restaurar ambas desde sus tablas.
		await page.goto("/papelera");

		const tablaTareas = page.locator(
			'table[aria-label="Tareas en la papelera"]',
		);
		const filaTarea = tablaTareas.locator("tbody tr", {
			hasText: tituloTarea,
		});
		await expect(filaTarea).toBeVisible();
		await filaTarea.hover();
		await filaTarea
			.getByRole("button", { name: `Restaurar ${tituloTarea}`, exact: true })
			.click();
		await expect(filaTarea).toHaveCount(0);

		const tablaNotas = page.locator('table[aria-label="Notas en la papelera"]');
		const filaNota = tablaNotas.locator("tbody tr", { hasText: tituloNota });
		await expect(filaNota).toBeVisible();
		await filaNota.hover();
		await filaNota
			.getByRole("button", { name: `Restaurar ${tituloNota}`, exact: true })
			.click();
		await expect(filaNota).toHaveCount(0);

		// 4. Recargar /papelera y verificar que ya no aparecen.
		await page.reload();
		await expect(page.getByText(tituloTarea, { exact: true })).toHaveCount(0);
		await expect(page.getByText(tituloNota, { exact: true })).toHaveCount(0);

		// 5. Verificar que la tarea reaparece en /tareas y la nota vuelve a ser accesible en /notas/$id.
		await page.goto("/tareas");
		await page.getByLabel("Buscar por título").fill(tituloTarea);
		await expect(
			page.getByRole("button", { name: tituloTarea, exact: true }),
		).toBeVisible();

		await page.goto(`/notas/${notaId}`);
		await expect(page.getByLabel("Título")).toHaveValue(tituloNota);
	});
});
