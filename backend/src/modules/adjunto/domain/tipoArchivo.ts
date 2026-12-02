import { detectarTipoImagen } from "@/core/shared/domain/tipoImagen";

/** Se sirven siempre como `text/plain`: nunca se interpretan como HTML. */
const TEXTO = [
	"txt",
	"md",
	"csv",
	"tsv",
	"json",
	"sql",
	"log",
	"xml",
	"yaml",
	"yml",
];
/** Formatos ZIP por dentro (Office moderno, OpenDocument y el propio ZIP). */
const ZIP: Record<string, string> = {
	zip: "application/zip",
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	odt: "application/vnd.oasis.opendocument.text",
	ods: "application/vnd.oasis.opendocument.spreadsheet",
	odp: "application/vnd.oasis.opendocument.presentation",
};
/** Office antiguo (contenedor OLE). */
const OLE: Record<string, string> = {
	doc: "application/msword",
	xls: "application/vnd.ms-excel",
	ppt: "application/vnd.ms-powerpoint",
};
const IMAGEN: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	webp: "image/webp",
};

/** Lista blanca, para los mensajes de error. */
export const EXTENSIONES_ARCHIVO = [
	...TEXTO,
	"pdf",
	...Object.keys(ZIP),
	...Object.keys(OLE),
	...Object.keys(IMAGEN),
];

const utf8 = new TextDecoder("utf-8", { fatal: true });

/**
 * Tipo de un archivo adjunto según su extensión (lista blanca) y comprobado por sus
 * bytes: el `Content-Type` del cliente no es de fiar y un `.exe` renombrado a `.pdf`
 * no pasa. `null` si no se admite o no es lo que dice ser.
 */
export function detectarTipoArchivo(
	nombre: string,
	datos: Uint8Array,
): { tipo: string; ext: string } | null {
	const ext = nombre.includes(".")
		? (nombre.split(".").pop()?.toLowerCase() ?? "")
		: "";
	const empieza = (bytes: number[]) => bytes.every((b, i) => datos[i] === b);

	if (TEXTO.includes(ext)) {
		if (datos.includes(0)) return null;
		try {
			utf8.decode(datos);
		} catch {
			return null;
		}
		return { tipo: "text/plain; charset=utf-8", ext };
	}
	if (ext === "pdf") {
		return empieza([0x25, 0x50, 0x44, 0x46, 0x2d]) // %PDF-
			? { tipo: "application/pdf", ext }
			: null;
	}
	if (ZIP[ext]) {
		// PK\x03\x04, o PK\x05\x06 en un ZIP vacío.
		return empieza([0x50, 0x4b, 0x03, 0x04]) ||
			empieza([0x50, 0x4b, 0x05, 0x06])
			? { tipo: ZIP[ext], ext }
			: null;
	}
	if (OLE[ext]) {
		return empieza([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
			? { tipo: OLE[ext], ext }
			: null;
	}
	if (IMAGEN[ext]) {
		return detectarTipoImagen(datos)?.tipo === IMAGEN[ext]
			? { tipo: IMAGEN[ext], ext }
			: null;
	}
	return null;
}
