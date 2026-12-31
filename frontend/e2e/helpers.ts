import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, type Page } from "@playwright/test";

const TOKEN_HEX = /^[a-f0-9]{64}$/i;

type EstadoSesionGuardado = Awaited<
	ReturnType<ReturnType<Page["context"]>["storageState"]>
>;

function rutaCacheSesion(email: string): string | null {
	const rutaLog = process.env.PLAYWRIGHT_CORREOS_LOG;
	if (!rutaLog) return null;
	const slug = email.toLowerCase().replace(/[^a-z0-9]/g, "_");
	return join(dirname(rutaLog), `sesion-${slug}.json`);
}

async function restaurarSesionDesdeCache(
	page: Page,
	rutaCache: string,
): Promise<boolean> {
	if (!existsSync(rutaCache)) return false;
	try {
		const estado = JSON.parse(
			readFileSync(rutaCache, "utf8"),
		) as EstadoSesionGuardado;
		if (estado.cookies.length > 0) {
			await page.context().addCookies(estado.cookies);
		}
		const items = estado.origins[0]?.localStorage ?? [];
		if (items.length === 0) return false;

		await page.goto("/login");
		await page.evaluate((entradas) => {
			for (const { name, value } of entradas) {
				window.localStorage.setItem(name, value);
			}
		}, items);
		await page.goto("/dashboard");
		await expect(page).toHaveURL(/\/dashboard/);
		return true;
	} catch {
		return false;
	}
}

export async function iniciarSesion(
	page: Page,
	email: string,
	password = "SecurePass123!",
): Promise<void> {
	// El saludo de fiestas (`Navidad.tsx`) es modal y se traga clics: se da por visto.
	await page.addInitScript(() => {
		const anio = new Date().getFullYear();
		for (const fiesta of [
			`navidad-${anio}`,
			`anio-nuevo-${anio}`,
			`anio-nuevo-${anio + 1}`,
		]) {
			localStorage.setItem(`saludo-fiestas-${fiesta}`, "1");
		}
	});

	const rutaCache = rutaCacheSesion(email);
	if (rutaCache && (await restaurarSesionDesdeCache(page, rutaCache))) {
		return;
	}

	await page.goto("/login");
	await page.getByLabel("Correo electrónico").fill(email);
	await page.getByLabel("Contraseña").fill(password);
	await page.getByRole("button", { name: "Iniciar sesión" }).click();

	await expect(page).not.toHaveURL(/\/login$/);
	await expect(page).toHaveURL(/\/dashboard/);

	if (rutaCache) {
		const estado = await page.context().storageState();
		writeFileSync(rutaCache, JSON.stringify(estado), "utf8");
	}
}

export async function crearTareaPersonal(
	page: Page,
	titulo: string,
): Promise<number> {
	await page.goto("/tareas/nueva");
	await page.getByLabel("Título").fill(titulo);
	await page.getByRole("button", { name: /^Crear/ }).click();

	await expect(page).toHaveURL(/\/tareas(?:\?|$)/);
	await page.getByLabel("Buscar por título").fill(titulo);

	const botonTarea = page.getByRole("button", { name: titulo, exact: true });
	await expect(botonTarea).toBeVisible();
	await botonTarea.click();

	await expect(page).toHaveURL(/\/tareas\/(\d+)$/);
	const match = page.url().match(/\/tareas\/(\d+)$/);
	if (!match?.[1]) {
		throw new Error(`No se pudo extraer el id de la tarea desde ${page.url()}`);
	}
	return Number(match[1]);
}

export async function crearNotaPersonal(
	page: Page,
	titulo: string,
): Promise<number> {
	await page.goto("/notas/nueva");
	await page.getByLabel("Título").fill(titulo);
	await page.getByRole("button", { name: /^Crear/ }).click();

	await expect(page).toHaveURL(/\/notas\/(\d+)/);
	await expect(page.getByLabel("Título")).toHaveValue(titulo);

	const match = page.url().match(/\/notas\/(\d+)/);
	if (!match?.[1]) {
		throw new Error(`No se pudo extraer el id de la nota desde ${page.url()}`);
	}
	return Number(match[1]);
}

export async function leerUltimoTokenInvitacion(
	email?: string,
): Promise<string> {
	const rutaLog = process.env.PLAYWRIGHT_CORREOS_LOG;
	if (!rutaLog) {
		throw new Error(
			"PLAYWRIGHT_CORREOS_LOG no está definida; ejecuta los tests con scripts/test-e2e-web.ts",
		);
	}
	const objetivo = email?.trim().toLowerCase();
	let tokenEncontrado = "";

	await expect
		.poll(
			() => {
				if (!existsSync(rutaLog)) return "";
				const lineas = readFileSync(rutaLog, "utf8")
					.split(/\r?\n/)
					.filter(Boolean);
				for (let i = lineas.length - 1; i >= 0; i--) {
					const linea = lineas[i];
					try {
						const entrada = JSON.parse(linea) as {
							email?: string;
							token?: string;
						};
						if (
							entrada.token &&
							TOKEN_HEX.test(entrada.token) &&
							(!objetivo || entrada.email?.toLowerCase() === objetivo)
						) {
							tokenEncontrado = entrada.token;
							return tokenEncontrado;
						}
					} catch {
						if (!objetivo) {
							const match = linea.match(/\/invitacion\?token=([a-f0-9]{64})/i);
							if (match?.[1]) {
								tokenEncontrado = match[1];
								return tokenEncontrado;
							}
						}
					}
				}
				return "";
			},
			{ timeout: 15_000 },
		)
		.toMatch(TOKEN_HEX);

	return tokenEncontrado;
}
