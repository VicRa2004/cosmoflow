import {
	appendFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const RAIZ = path.resolve(import.meta.dirname, "..");
const BACKEND_DIR = path.join(RAIZ, "backend");
const FRONTEND_DIR = path.join(RAIZ, "frontend");

/** Carga `backend/.env` solo para variables ausentes (en CI ya vienen en `process.env`). */
function cargarEnvBackend(): void {
	const rutaEnv = path.join(BACKEND_DIR, ".env");
	if (!existsSync(rutaEnv)) return;
	for (const linea of readFileSync(rutaEnv, "utf8").split(/\r?\n/)) {
		const limpia = linea.trim();
		if (!limpia || limpia.startsWith("#")) continue;
		const sep = limpia.indexOf("=");
		if (sep === -1) continue;
		const clave = limpia.slice(0, sep).trim();
		let valor = limpia.slice(sep + 1).trim();
		if (
			(valor.startsWith('"') && valor.endsWith('"')) ||
			(valor.startsWith("'") && valor.endsWith("'"))
		) {
			valor = valor.slice(1, -1);
		}
		if (process.env[clave] === undefined) {
			process.env[clave] = valor;
		}
	}
}

function puertoLibre(): Promise<number> {
	return new Promise((resolve, reject) => {
		const srv = net.createServer();
		srv.unref();
		srv.on("error", reject);
		srv.listen(0, "127.0.0.1", () => {
			const addr = srv.address();
			if (!addr || typeof addr === "string") {
				srv.close();
				reject(new Error("No se pudo reservar un puerto libre"));
				return;
			}
			const { port } = addr;
			srv.close(() => resolve(port));
		});
	});
}

async function esperarHttp(
	url: string,
	nombre: string,
	timeoutMs = 30_000,
): Promise<void> {
	const limite = Date.now() + timeoutMs;
	let ultimoError = "";
	while (Date.now() < limite) {
		try {
			const res = await fetch(url);
			if (res.ok) return;
			ultimoError = `HTTP ${res.status}`;
		} catch (err) {
			ultimoError = err instanceof Error ? err.message : String(err);
		}
		await Bun.sleep(250);
	}
	throw new Error(
		`Tiempo agotado esperando a ${nombre} (${url}): ${ultimoError}`,
	);
}

function ejecutarSync(
	cmd: string[],
	cwd: string,
	env: Record<string, string | undefined>,
): void {
	const { exitCode } = Bun.spawnSync(cmd, {
		cwd,
		env,
		stdio: ["inherit", "inherit", "inherit"],
	});
	if (exitCode !== 0) {
		process.exitCode = exitCode;
		throw new Error(
			`El comando "${cmd.join(" ")}" falló con código ${exitCode}`,
		);
	}
}

/** Reenvía stdout del backend a consola y registra los tokens de invitación con su destinatario. */
async function capturarSalidaBackend(
	stream: ReadableStream<Uint8Array>,
	rutaLog: string,
): Promise<void> {
	const reader = stream.getReader();
	const decoder = new TextDecoder("utf-8");
	let lineaPendiente = "";
	let destinatarioActual = "";

	const procesarLinea = (linea: string) => {
		const mPara = linea.match(/\[Mailer\]\s+Para:\s*([^\s]+)/i);
		if (mPara?.[1]) {
			destinatarioActual = mPara[1].trim().toLowerCase();
		}
		for (const m of linea.matchAll(/\/invitacion\?token=([a-f0-9]{64})/gi)) {
			const token = m[1]?.toLowerCase();
			if (token) {
				appendFileSync(
					rutaLog,
					`${JSON.stringify({ email: destinatarioActual, token })}\n`,
					"utf8",
				);
				destinatarioActual = "";
			}
		}
	};

	const procesarFragmento = (texto: string) => {
		const lineas = (lineaPendiente + texto).split(/\r?\n/);
		lineaPendiente = lineas.pop() ?? "";
		for (const linea of lineas) {
			procesarLinea(linea);
		}
	};

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			process.stdout.write(value);
			procesarFragmento(decoder.decode(value, { stream: true }));
		}
		const resto = decoder.decode();
		if (resto) procesarFragmento(resto);
		if (lineaPendiente) procesarLinea(lineaPendiente);
	} finally {
		reader.releaseLock();
	}
}

async function detenerProceso(proceso: Bun.Subprocess | undefined) {
	if (!proceso) return;
	proceso.kill("SIGTERM");
	const forzar = setTimeout(() => proceso.kill("SIGKILL"), 3_000);
	await proceso.exited;
	clearTimeout(forzar);
}

async function main() {
	cargarEnvBackend();

	const dbUrl = process.env.DATABASE_URL_TEST || process.env.DATABASE_URL;
	if (!dbUrl) {
		console.error(
			"❌ Define DATABASE_URL_TEST o DATABASE_URL antes de lanzar test:e2e:web.",
		);
		process.exit(1);
	}

	const dirTmp = mkdtempSync(path.join(os.tmpdir(), "cosmoflow-e2e-"));
	const dirUploadsTmp = path.join(dirTmp, "uploads");
	mkdirSync(dirUploadsTmp, { recursive: true });
	const archivoCorreosLog = path.join(dirTmp, "correos.log");
	writeFileSync(archivoCorreosLog, "", "utf8");

	let backend: ReturnType<typeof Bun.spawn> | undefined;
	let frontend: ReturnType<typeof Bun.spawn> | undefined;
	let playwright: ReturnType<typeof Bun.spawn> | undefined;
	let lecturaStdout: Promise<void> | undefined;

	try {
		const envBackend: Record<string, string | undefined> = {
			...process.env,
			DATABASE_URL: dbUrl,
			NODE_ENV: "test",
			SMTP_HOST: "",
			RESEND_API_KEY: "",
			S3_BUCKET: "",
			STORAGE_DIR: dirUploadsTmp,
		};

		const prismaBin = path.join(
			BACKEND_DIR,
			"node_modules/prisma/build/index.js",
		);
		ejecutarSync(
			["bun", prismaBin, "migrate", "deploy"],
			BACKEND_DIR,
			envBackend,
		);
		ejecutarSync(["bun", "prisma/seed-demo.ts"], BACKEND_DIR, envBackend);

		const puertoBackend = await puertoLibre();
		const puertoFrontend = await puertoLibre();
		const urlBackend = `http://localhost:${puertoBackend}`;
		const urlFrontend = `http://localhost:${puertoFrontend}`;

		// Desde aquí una señal pasa por el `finally`; antes no hay procesos que cerrar.
		const corte = Promise.withResolvers<never>();
		for (const [senal, codigo] of [
			["SIGINT", 130],
			["SIGTERM", 143],
		] as const) {
			process.on(senal, () => {
				process.exitCode = codigo;
				corte.reject(new Error(`Interrumpido por ${senal}`));
			});
		}

		const procBackend = Bun.spawn(["bun", "src/index.ts"], {
			cwd: BACKEND_DIR,
			env: {
				...envBackend,
				PORT: String(puertoBackend),
				CORS_ORIGIN: urlFrontend,
				APP_URL: urlFrontend,
			},
			stdout: "pipe",
			stderr: "inherit",
		});
		backend = procBackend;
		lecturaStdout = capturarSalidaBackend(
			procBackend.stdout,
			archivoCorreosLog,
		);

		// Sin pasar por pnpm: la señal solo le llegaría a él y Vite seguiría vivo.
		frontend = Bun.spawn(
			[
				"node",
				"node_modules/vite/bin/vite.js",
				"--port",
				String(puertoFrontend),
				"--strictPort",
			],
			{
				cwd: FRONTEND_DIR,
				env: {
					...process.env,
					VITE_API_URL: urlBackend,
				},
				stdout: "inherit",
				stderr: "inherit",
			},
		);

		await Promise.race([
			corte.promise,
			Promise.all([
				esperarHttp(`${urlBackend}/health`, "backend"),
				esperarHttp(`${urlFrontend}/login`, "frontend"),
			]),
		]);

		playwright = Bun.spawn(
			[
				"node",
				"node_modules/@playwright/test/cli.js",
				"test",
				...process.argv.slice(2),
			],
			{
				cwd: FRONTEND_DIR,
				env: {
					...process.env,
					PLAYWRIGHT_BASE_URL: urlFrontend,
					PLAYWRIGHT_CORREOS_LOG: archivoCorreosLog,
				},
				stdio: ["inherit", "inherit", "inherit"],
			},
		);

		process.exitCode = await Promise.race([corte.promise, playwright.exited]);
	} catch (err) {
		console.error(err instanceof Error ? err.message : err);
		if (!process.exitCode) process.exitCode = 1;
	} finally {
		await Promise.allSettled([
			detenerProceso(playwright),
			detenerProceso(frontend),
			detenerProceso(backend),
			lecturaStdout,
		]);
		try {
			rmSync(dirTmp, {
				recursive: true,
				force: true,
				maxRetries: 5,
				retryDelay: 100,
			});
		} catch (err) {
			console.warn(`No se pudo eliminar ${dirTmp}:`, err);
		}
	}
}

await main();
// Tras un corte queda pendiente la espera HTTP, que retendría el proceso.
process.exit();
