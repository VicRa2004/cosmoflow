import { expect, test } from "@playwright/test";
import { crearTareaPersonal, iniciarSesion } from "./helpers";

test.describe("Tablero Kanban de tareas", () => {
	test("transiciones de estado, persistencia y filtros en vista tablero", async ({
		page,
	}) => {
		const marca = Date.now();
		const t1 = `Kanban A ${marca}`;
		const t2 = `Kanban B ${marca}`;

		await iniciarSesion(page, "usuario@dev.com");

		const id1 = await crearTareaPersonal(page, t1);
		await crearTareaPersonal(page, t2);

		// Fijar t1 desde su vista de lectura.
		await page.goto(`/tareas/${id1}`);
		await page.getByRole("button", { name: "Fijar", exact: true }).click();
		await expect(
			page.getByRole("button", { name: "Desfijar", exact: true }),
		).toBeVisible();

		// Ir a /tareas y cambiar a vista Tablero.
		await page.goto("/tareas");
		await page.getByRole("button", { name: "Tablero", exact: true }).click();
		await expect(page).toHaveURL(/[?&]vista=tablero/);

		const colPendiente = page.locator('section[aria-label="Pendiente"]');
		const colEnProgreso = page.locator('section[aria-label="En progreso"]');
		const colCompletada = page.locator('section[aria-label="Completada"]');
		const colCancelada = page.locator('section[aria-label="Cancelada"]');

		await expect(colPendiente).toBeVisible();
		await expect(colEnProgreso).toBeVisible();
		await expect(colCompletada).toBeVisible();
		await expect(colCancelada).toBeVisible();

		await expect(colPendiente.getByText(t1, { exact: true })).toBeVisible();
		await expect(colPendiente.getByText(t2, { exact: true })).toBeVisible();

		// Cambiar t1: Pendiente -> En progreso -> Completada y comprobar persistencia.
		await page.getByLabel(`Estado de «${t1}»`).selectOption("en_progreso");
		await expect(colEnProgreso.getByText(t1, { exact: true })).toBeVisible();

		await page.getByLabel(`Estado de «${t1}»`).selectOption("completada");
		await expect(colCompletada.getByText(t1, { exact: true })).toBeVisible();

		await page.reload();
		await expect(colCompletada.getByText(t1, { exact: true })).toBeVisible();

		// Filtros en tablero: estado oculto, búsqueda por título y toggle Fijadas.
		await expect(page.getByLabel("Filtrar por estado")).toBeHidden();

		const campoBusqueda = page.getByLabel("Buscar por título");
		await campoBusqueda.fill(t1);
		await expect(colCompletada.getByText(t1, { exact: true })).toBeVisible();
		await expect(page.getByText(t2, { exact: true })).toBeHidden();

		await campoBusqueda.fill("");
		await expect(colPendiente.getByText(t2, { exact: true })).toBeVisible();

		const botonFijadas = page.getByRole("button", {
			name: "Fijadas",
			exact: true,
		});
		await expect(botonFijadas).toHaveAttribute("aria-pressed", "false");
		await botonFijadas.click();
		await expect(botonFijadas).toHaveAttribute("aria-pressed", "true");
		await expect(colCompletada.getByText(t1, { exact: true })).toBeVisible();
		await expect(page.getByText(t2, { exact: true })).toBeHidden();

		await botonFijadas.click();
		await expect(botonFijadas).toHaveAttribute("aria-pressed", "false");
		await expect(colCompletada.getByText(t1, { exact: true })).toBeVisible();
		await expect(colPendiente.getByText(t2, { exact: true })).toBeVisible();
	});
});
