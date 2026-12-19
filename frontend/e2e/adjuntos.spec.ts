import { Buffer } from "node:buffer";
import { expect, type Page, test } from "@playwright/test";
import {
	crearNotaPersonal,
	crearTareaPersonal,
	iniciarSesion,
} from "./helpers";

async function probarFlujoAdjunto(
	page: Page,
	ruta: string,
	nombreArchivo: string,
): Promise<void> {
	await page.goto(ruta);

	const seccion = page.locator('section[aria-labelledby="archivos"]');
	await expect(seccion).toBeVisible();

	await seccion.locator('input[type="file"]').setInputFiles({
		name: nombreArchivo,
		mimeType: "text/plain",
		buffer: Buffer.from(`Archivo adjunto E2E para ${ruta}\n`, "utf8"),
	});

	await expect(
		seccion.getByRole("heading", { name: /Archivos adjuntos\s*\(1\)/ }),
	).toBeVisible();
	await expect(seccion.getByText(nombreArchivo, { exact: true })).toBeVisible();
	await expect(
		seccion.getByRole("button", {
			name: `Vista previa de ${nombreArchivo}`,
			exact: true,
		}),
	).toBeVisible();
	await expect(
		seccion.getByRole("button", {
			name: `Descargar ${nombreArchivo}`,
			exact: true,
		}),
	).toBeVisible();
	await expect(
		seccion.getByRole("button", {
			name: `Quitar ${nombreArchivo}`,
			exact: true,
		}),
	).toBeVisible();

	// Persistencia tras recargar.
	await page.reload();
	await expect(
		seccion.getByRole("heading", { name: /Archivos adjuntos\s*\(1\)/ }),
	).toBeVisible();
	await expect(seccion.getByText(nombreArchivo, { exact: true })).toBeVisible();

	// Quitar el archivo con confirmación y verificar que no vuelve al recargar.
	await seccion
		.getByRole("button", { name: `Quitar ${nombreArchivo}`, exact: true })
		.click();

	const dialogo = page.getByRole("dialog");
	await expect(
		dialogo.getByRole("heading", { name: "¿Quitar el archivo?" }),
	).toBeVisible();
	await dialogo.getByRole("button", { name: "Quitar", exact: true }).click();

	await expect(seccion.getByText(nombreArchivo, { exact: true })).toHaveCount(
		0,
	);

	await page.reload();
	await expect(seccion.getByText(nombreArchivo, { exact: true })).toHaveCount(
		0,
	);
}

test.describe("Archivos adjuntos", () => {
	test("subir, verificar persistencia y quitar adjuntos en tarea y nota", async ({
		page,
	}) => {
		const marca = Date.now();
		const tituloTarea = `Tarea Adjunto E2E ${marca}`;
		const tituloNota = `Nota Adjunto E2E ${marca}`;

		await iniciarSesion(page, "usuario@dev.com");

		const tareaId = await crearTareaPersonal(page, tituloTarea);
		const notaId = await crearNotaPersonal(page, tituloNota);

		await probarFlujoAdjunto(
			page,
			`/tareas/${tareaId}`,
			`adjunto-tarea-${marca}.txt`,
		);
		await probarFlujoAdjunto(
			page,
			`/notas/${notaId}`,
			`adjunto-nota-${marca}.txt`,
		);
	});
});
