import { detectarTipoImagen } from "@/core/shared/domain/tipoImagen";
import type { PlataformaArtefacto } from "./Release";

const TEXTO = ["md", "txt", "json", "yaml", "yml", "csv"] as const;

const ZIP: Record<string, string> = {
	apk: "application/vnd.android.package-archive",
	aab: "application/x-authorware-bin",
	ipa: "application/octet-stream",
	zip: "application/zip",
	msix: "application/msix",
};

const IMAGEN: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	webp: "image/webp",
};

const COMPUESTAS = ["tar.gz", "tar.xz"] as const;

export const EXTENSIONES_ARTEFACTO = [
	"apk",
	"aab",
	"ipa",
	"zip",
	"exe",
	"msi",
	"msix",
	"appimage",
	"deb",
	"rpm",
	"flatpak",
	"flatpakref",
	"tar.gz",
	"tgz",
	"tar.xz",
	"dmg",
	"pkg",
	"png",
	"jpg",
	"jpeg",
	"webp",
	"svg",
	"pdf",
	...TEXTO,
] as const;

const utf8 = new TextDecoder("utf-8", { fatal: true });

export function extraerExtensionArtefacto(nombre: string): string {
	const limpio = nombre.trim().toLowerCase();
	for (const comp of COMPUESTAS) {
		if (limpio.endsWith(`.${comp}`)) return comp;
	}
	if (!limpio.includes(".")) return "";
	return limpio.split(".").pop() ?? "";
}

function esUtf8SinNul(datos: Uint8Array): string | null {
	if (datos.includes(0)) return null;
	try {
		return utf8.decode(datos);
	} catch {
		return null;
	}
}

function empieza(datos: Uint8Array, bytes: number[], desde = 0): boolean {
	if (datos.length < desde + bytes.length) return false;
	return bytes.every((b, i) => datos[desde + i] === b);
}

function esDmgValido(datos: Uint8Array): boolean {
	// UDIF termina con el tráiler `koly` en los últimos 512 bytes; otros DMG usan zlib, bzip2 o xar.
	if (
		datos.length >= 512 &&
		empieza(datos, [0x6b, 0x6f, 0x6c, 0x79], datos.length - 512)
	) {
		return true;
	}
	return (
		empieza(datos, [0x78, 0x01]) ||
		empieza(datos, [0x78, 0x9c]) ||
		empieza(datos, [0x78, 0xda]) ||
		empieza(datos, [0x42, 0x5a, 0x68]) || // BZh
		empieza(datos, [0x78, 0x61, 0x72, 0x21]) // xar!
	);
}

/**
 * Valida un artefacto de release por extensión (lista blanca) y firma binaria real
 * (magic bytes). Devuelve el MIME seguro para servir como descarga, o `null` si no coincide.
 */
export function detectarTipoArtefacto(
	nombre: string,
	datos: Uint8Array,
): { tipo: string; ext: string } | null {
	if (datos.byteLength === 0) return null;
	const ext = extraerExtensionArtefacto(nombre);
	if (!ext) return null;

	if (ZIP[ext]) {
		return empieza(datos, [0x50, 0x4b, 0x03, 0x04]) ||
			empieza(datos, [0x50, 0x4b, 0x05, 0x06])
			? { tipo: ZIP[ext], ext }
			: null;
	}
	if (ext === "exe") {
		return empieza(datos, [0x4d, 0x5a])
			? { tipo: "application/vnd.microsoft.portable-executable", ext }
			: null;
	}
	if (ext === "msi") {
		return empieza(datos, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
			? { tipo: "application/x-msi", ext }
			: null;
	}
	if (ext === "appimage") {
		return empieza(datos, [0x7f, 0x45, 0x4c, 0x46])
			? { tipo: "application/x-executable", ext }
			: null;
	}
	if (ext === "deb") {
		return empieza(datos, [0x21, 0x3c, 0x61, 0x72, 0x63, 0x68, 0x3e, 0x0a])
			? { tipo: "application/vnd.debian.binary-package", ext }
			: null;
	}
	if (ext === "rpm") {
		return empieza(datos, [0xed, 0xab, 0xee, 0xdb])
			? { tipo: "application/x-rpm", ext }
			: null;
	}
	if (ext === "tar.gz" || ext === "tgz") {
		return empieza(datos, [0x1f, 0x8b])
			? { tipo: "application/gzip", ext }
			: null;
	}
	if (ext === "tar.xz") {
		return empieza(datos, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])
			? { tipo: "application/x-xz", ext }
			: null;
	}
	if (ext === "dmg") {
		return esDmgValido(datos)
			? { tipo: "application/x-apple-diskimage", ext }
			: null;
	}
	if (ext === "pkg") {
		return empieza(datos, [0x78, 0x61, 0x72, 0x21])
			? { tipo: "application/x-newton-compatible-pkg", ext }
			: null;
	}
	if (ext === "flatpak" || ext === "flatpakref") {
		if (empieza(datos, [0x1f, 0x8b]) || esUtf8SinNul(datos) !== null) {
			return { tipo: "application/octet-stream", ext };
		}
		return null;
	}
	if (IMAGEN[ext]) {
		return detectarTipoImagen(datos)?.tipo === IMAGEN[ext]
			? { tipo: IMAGEN[ext], ext }
			: null;
	}
	if (ext === "svg") {
		const texto = esUtf8SinNul(datos);
		return texto?.toLowerCase().includes("<svg")
			? { tipo: "image/svg+xml", ext }
			: null;
	}
	if (ext === "pdf") {
		return empieza(datos, [0x25, 0x50, 0x44, 0x46, 0x2d])
			? { tipo: "application/pdf", ext }
			: null;
	}
	if ((TEXTO as readonly string[]).includes(ext)) {
		return esUtf8SinNul(datos) !== null
			? { tipo: "text/plain; charset=utf-8", ext }
			: null;
	}
	return null;
}

export function inferirPlataforma(nombre: string): PlataformaArtefacto {
	const ext = extraerExtensionArtefacto(nombre);
	if (ext === "apk" || ext === "aab") return "android";
	if (ext === "ipa") return "ios";
	if (ext === "exe" || ext === "msi" || ext === "msix") return "windows";
	if (
		ext === "appimage" ||
		ext === "deb" ||
		ext === "rpm" ||
		ext === "flatpak" ||
		ext === "flatpakref"
	) {
		return "linux";
	}
	if (ext === "dmg" || ext === "pkg") return "macos";
	if (
		ext === "png" ||
		ext === "jpg" ||
		ext === "jpeg" ||
		ext === "webp" ||
		ext === "svg" ||
		ext === "pdf" ||
		ext === "md" ||
		ext === "txt"
	) {
		return "recursos";
	}
	return "otro";
}
