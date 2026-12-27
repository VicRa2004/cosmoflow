import { OpenAPIHono } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { logger } from "hono/logger";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { Scalar } from "@scalar/hono-api-reference";
import { openApiConfig } from "@/core/config/openapi";
import { env } from "@/core/config/env";
import { prisma } from "@/core/config/prisma";
import { serveStatic } from "@hono/bun";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { existsSync } from "node:fs";
import path from "node:path";

import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";
import { contexto } from "@/core/shared/infrastructure/contexto";
import { container } from "@/core/shared/infrastructure/di/container";
import { log } from "@/core/shared/infrastructure/logger";
import { rateLimit } from "@/core/shared/infrastructure/http/rateLimit";
import { responderError } from "@/core/shared/infrastructure/http/respuestaError";
import {
	idDeTraza,
	reportarError,
	urlIngesta,
} from "@/core/shared/infrastructure/monitoreo";
import { modules } from "@/modules";

const app = new OpenAPIHono();
const isProd = env.NODE_ENV === "prod";

/** Una línea JSON por petición (prod): la recogen los logs de Dokploy tal cual. */
const jsonLogger: MiddlewareHandler = async (c, next) => {
	const start = performance.now();
	await next();
	log.info("peticion", {
		method: c.req.method,
		path: c.req.path,
		status: c.res.status,
		ms: Math.round(performance.now() - start),
	});
};

// 1. Middlewares Nativos (Reemplazan a helmet, morgan y cors)
app.use("*", secureHeaders());
// El conector MCP y su OAuth los usan clientes de cualquier dominio (MCP Inspector, apps web).
// Van con Bearer, sin cookies, así que abrirlos no expone la sesión de la web.
const RUTAS_ABIERTAS = [
	"/mcp",
	"/.well-known/",
	"/api/oauth/registro",
	"/api/oauth/token",
];
app.use(
	"*",
	cors({
		origin: (origin, c) =>
			RUTAS_ABIERTAS.some((ruta) => c.req.path.startsWith(ruta)) ||
			env.CORS_ORIGIN.includes(origin)
				? origin
				: null,
		exposeHeaders: [
			"WWW-Authenticate",
			"ETag",
			"RateLimit-Limit",
			"RateLimit-Remaining",
			"RateLimit-Reset",
			"Retry-After",
		],
	}),
);
app.use("*", requestId());
// Contexto de la petición (requestId, usuarioId) para logs, eventos y auditoría.
app.use("*", (c, next) =>
	contexto.ejecutar(
		{
			requestId: c.get("requestId"),
			traceId: idDeTraza(c.req.header("traceparent")),
		},
		next,
	),
);
app.use("*", isProd ? jsonLogger : logger());
// Nota: express.json() desaparece. Hono procesa el JSON automáticamente
// cuando llamas a c.req.json() en tus controladores.

// 2. Documentación de la API (Scalar)
// El documento se genera al pedirlo, con las rutas ya montadas en el paso 4.
app.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
	type: "http",
	scheme: "bearer",
	bearerFormat: "JWT",
	description: "Introduce el token JWT con formato Bearer <token>",
});
app.doc("/openapi.json", openApiConfig);
app.get("/api-docs.json", (c) => c.redirect("/openapi.json"));
app.get(
	"/docs",
	Scalar({
		url: "/openapi.json",
		pageTitle: "Cosmoflow API Reference",
		theme: "purple",
	}),
);
app.get("/api-docs", (c) => c.redirect("/docs"));

// Liveness: el proceso responde (sin BD, para no reiniciar el contenedor si cae Postgres).
app.get("/health", (c) => c.json({ status: "ok" }));
// Readiness: la BD responde.
app.get("/ready", async (c) => {
	try {
		await prisma.$queryRaw`SELECT 1`;
		return c.json({ status: "ok" });
	} catch {
		return c.json({ status: "unavailable" }, 503);
	}
});

// Túnel de la web hacia GlitchTip: desde el propio dominio no lo cortan los bloqueadores.
app.post(
	"/api/monitoreo",
	rateLimit({ windowMs: 60_000, limit: 30 }),
	bodyLimit({ maxSize: 256 * 1024 }),
	async (c) => {
		const sobre = await c.req.text();
		const destino = urlIngesta(sobre);
		if (!destino) return c.body(null, 400);
		try {
			const res = await fetch(destino, { method: "POST", body: sobre });
			return c.body(null, res.ok ? 200 : 502);
		} catch {
			return c.body(null, 502);
		}
	},
);

// 3-4. Rutas de cada módulo activo (lista en src/modules.ts)
for (const module of modules) module.mount?.(app, container);

// 5. Global Error Handler
app.onError((err, c) => {
	const id = c.get("requestId");
	if (isProd) {
		log.error(err.message, { stack: err.stack });
	} else {
		console.error(`[${id}]`, err);
	}

	let status: ContentfulStatusCode = 500;
	if (
		typeof err === "object" &&
		err !== null &&
		"status" in err &&
		typeof (err as { status: unknown }).status === "number"
	) {
		const parsedStatus = (err as { status: number }).status;
		if (parsedStatus >= 400 && parsedStatus <= 599) {
			status = parsedStatus as ContentfulStatusCode;
		}
	}

	if (status >= 500)
		reportarError(err, {
			requestId: id,
			usuarioId: contexto.actual().usuarioId,
			traceId: contexto.actual().traceId,
		});

	// En los 5xx no se expone el mensaje interno (ya queda en el log), sí el id para reportarlo.
	return responderError(c, status, {
		error: status >= 500 ? "Error interno del servidor" : err.message,
		codigo: status >= 500 ? CODIGOS_ERROR.ERROR_INTERNO : undefined,
	});
});

// 6. Servir Frontend en Producción (SPA)
const frontendDistPath = existsSync(
	path.resolve(process.cwd(), "frontend/dist"),
)
	? path.resolve(process.cwd(), "frontend/dist")
	: path.resolve(process.cwd(), "../frontend/dist");

if (
	(env.NODE_ENV === "prod" || process.env.SERVE_FRONTEND === "true") &&
	existsSync(frontendDistPath)
) {
	const relativeDist = path.relative(process.cwd(), frontendDistPath);

	// Servir archivos estáticos generados por Vite (assets, imágenes, etc.)
	app.use("/*", serveStatic({ root: relativeDist }));

	// Fallback para navegación SPA en rutas cliente
	app.get("*", async (c) => {
		const reqPath = c.req.path;
		if (
			reqPath.startsWith("/api") ||
			reqPath.startsWith("/.well-known") ||
			reqPath.startsWith("/mcp") ||
			reqPath.startsWith("/docs") ||
			reqPath.startsWith("/openapi") ||
			reqPath.startsWith("/api-docs")
		) {
			return c.notFound();
		}

		const indexPath = path.join(frontendDistPath, "index.html");
		if (existsSync(indexPath)) {
			return new Response(Bun.file(indexPath), {
				headers: {
					"Content-Type": "text/html; charset=utf-8",
				},
			});
		}

		return c.notFound();
	});
}

export { app };
