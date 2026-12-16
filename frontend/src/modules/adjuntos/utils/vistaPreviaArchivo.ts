import { unzipSync } from "fflate";
import type { ArchivoDto } from "../api/adjuntosApi";

export type TipoVistaPrevia =
	| "imagen"
	| "pdf"
	| "markdown"
	| "tabla"
	| "texto"
	| "zip"
	| "no_soportado";

export interface EntradaZip {
	nombre: string;
	bytes: number;
	esCarpeta: boolean;
}

const EXTENSIONES_IMAGEN = new Set(["png", "jpg", "jpeg", "webp"]);
const EXTENSIONES_TABLA = new Set(["csv", "tsv"]);
const EXTENSIONES_TEXTO = new Set([
	"txt",
	"json",
	"sql",
	"log",
	"xml",
	"yaml",
	"yml",
]);

export const MAX_BYTES_TEXTO_VISTA_PREVIA = 512 * 1024;
export const MAX_BYTES_ZIP_VISTA_PREVIA = 15 * 1024 * 1024;

export function extensionDeArchivo(nombre: string): string {
	const indice = nombre.lastIndexOf(".");
	return indice > 0 ? nombre.slice(indice + 1).toLowerCase() : "";
}

/** Determina el renderizador adecuado para un archivo adjunto. */
export function clasificarVistaPrevia(
	archivo: Pick<ArchivoDto, "nombre" | "tipo">,
): TipoVistaPrevia {
	const ext = extensionDeArchivo(archivo.nombre);
	const mime = archivo.tipo.split(";")[0]?.trim().toLowerCase() ?? "";

	if (EXTENSIONES_IMAGEN.has(ext) || mime.startsWith("image/")) return "imagen";
	if (ext === "pdf" || mime === "application/pdf") return "pdf";
	if (ext === "md") return "markdown";
	if (EXTENSIONES_TABLA.has(ext)) return "tabla";
	if (EXTENSIONES_TEXTO.has(ext) || mime.startsWith("text/")) return "texto";
	if (ext === "zip" || mime === "application/zip") return "zip";
	return "no_soportado";
}

export function formatearTamanoArchivo(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatearTextoVistaPrevia(
	texto: string,
	nombre: string,
	maxCaracteres = 200_000,
): { texto: string; truncado: boolean } {
	let contenido = texto;
	if (extensionDeArchivo(nombre) === "json") {
		try {
			contenido = JSON.stringify(JSON.parse(texto), null, 2);
		} catch {
			// Si el JSON está incompleto (por recorte o sintaxis), se muestra tal cual.
		}
	}
	if (contenido.length > maxCaracteres) {
		return {
			texto: contenido.slice(0, maxCaracteres),
			truncado: true,
		};
	}
	return { texto: contenido, truncado: false };
}

/**
 * Parsea CSV o TSV respetando campos entre comillas dobles y comillas escapadas (`""`).
 * Limita el número de filas para mantener fluido el render de archivos grandes.
 */
export function parsearTablaDelimitada(
	texto: string,
	separador: "," | "\t",
	maxFilas = 500,
): { filas: string[][]; truncado: boolean } {
	const limpio = texto.replace(/^\uFEFF/, "");
	const filas: string[][] = [];
	let fila: string[] = [];
	let celda = "";
	let enComillas = false;
	let truncado = false;

	const cerrarFila = () => {
		if (fila.length === 1 && fila[0] === "" && filas.length > 0) {
			fila = [];
			return;
		}
		if (filas.length >= maxFilas) {
			truncado = true;
			fila = [];
			return;
		}
		filas.push(fila);
		fila = [];
	};

	for (let i = 0; i < limpio.length; i++) {
		const c = limpio[i];
		if (enComillas) {
			if (c === '"' && limpio[i + 1] === '"') {
				celda += '"';
				i++;
			} else if (c === '"') {
				enComillas = false;
			} else {
				celda += c;
			}
			continue;
		}

		if (c === '"' && celda === "") {
			enComillas = true;
		} else if (c === separador) {
			fila.push(celda);
			celda = "";
		} else if (c === "\r" || c === "\n") {
			if (c === "\r" && limpio[i + 1] === "\n") i++;
			fila.push(celda);
			celda = "";
			cerrarFila();
			if (truncado) break;
		} else {
			celda += c;
		}
	}

	if (!truncado && (celda !== "" || fila.length > 0)) {
		fila.push(celda);
		cerrarFila();
	}

	return { filas, truncado };
}

/** Lista las entradas contenidas en un archivo ZIP ordenado por carpetas y nombre. */
export function listarEntradasZip(datos: Uint8Array): EntradaZip[] {
	const entradas = unzipSync(datos);
	return Object.entries(entradas)
		.map(([nombre, contenido]) => ({
			nombre,
			bytes: contenido.byteLength,
			esCarpeta: nombre.endsWith("/"),
		}))
		.sort((a, b) => a.nombre.localeCompare(b.nombre));
}
