import { existsSync } from "node:fs";
import path from "node:path";
import { serveStatic } from "@hono/bun";
import type { Env, Hono } from "hono";
import { compress } from "hono/compress";

const RUTAS_SERVIDOR = [
	"/api",
	"/.well-known",
	"/mcp",
	"/docs",
	"/openapi",
	"/api-docs",
];

/** Sirve el frontend compilado (`dist`, ruta absoluta) y su `index.html` en las rutas de la SPA. */
export function servirFrontend<E extends Env>(app: Hono<E>, dist: string) {
	// Solo los assets: comprimir todo retendría los eventos en vivo (SSE) y `/mcp`.
	// shortcut: gzip en cada descarga; precomprimir en el build si la CPU lo nota.
	app.use("/assets/*", compress());
	app.use(
		"/*",
		serveStatic({
			root: path.relative(process.cwd(), dist),
			// Vite pone un hash en el nombre de los assets: si cambian, cambia la URL.
			onFound: (_ruta, c) =>
				c.header(
					"Cache-Control",
					c.req.path.startsWith("/assets/")
						? "public, max-age=31536000, immutable"
						: "no-cache",
				),
		}),
	);

	// Fallback para navegación SPA en rutas cliente
	app.get("*", (c) => {
		const indexPath = path.join(dist, "index.html");
		if (
			RUTAS_SERVIDOR.some((ruta) => c.req.path.startsWith(ruta)) ||
			!existsSync(indexPath)
		) {
			return c.notFound();
		}
		return new Response(Bun.file(indexPath), {
			headers: {
				"Content-Type": "text/html; charset=utf-8",
				"Cache-Control": "no-cache",
			},
		});
	});
}
