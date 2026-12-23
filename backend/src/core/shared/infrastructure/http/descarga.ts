import type { Context } from "hono";

/** `filename` ASCII de respaldo y `filename*` con el nombre real (RFC 6266). */
const disposicion = (nombre: string) =>
	`attachment; filename="${nombre.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(nombre)}`;

/** Siempre descarga y nunca se interpreta: ni HTML ni scripts aunque alguien lo intente. */
export function descarga(
	c: Context,
	{
		datos,
		tipo,
		nombre,
	}: { datos: Uint8Array<ArrayBuffer>; tipo: string; nombre: string },
): Response {
	c.header("Content-Type", tipo);
	c.header("Content-Disposition", disposicion(nombre));
	c.header("X-Content-Type-Options", "nosniff");
	c.header("Content-Security-Policy", "sandbox");
	c.header("Cache-Control", "private, no-store");
	return c.body(datos);
}
