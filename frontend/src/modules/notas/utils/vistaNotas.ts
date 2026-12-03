export type VistaNotas = "carpetas" | "lista";

const CLAVE_VISTA = "cosmoflow:notas-vista";

const formatoMismoAnio = new Intl.DateTimeFormat("es", {
	day: "numeric",
	month: "short",
});

const formatoOtroAnio = new Intl.DateTimeFormat("es", {
	day: "numeric",
	month: "short",
	year: "numeric",
});

/** Lee la vista preferida del explorador de notas; por defecto `"carpetas"`. */
export function leerVistaNotas(): VistaNotas {
	try {
		const valor = window.localStorage.getItem(CLAVE_VISTA);
		return valor === "lista" || valor === "carpetas" ? valor : "carpetas";
	} catch {
		return "carpetas";
	}
}

/** Persiste la vista elegida para el explorador de notas. */
export function guardarVistaNotas(vista: VistaNotas): void {
	try {
		window.localStorage.setItem(CLAVE_VISTA, vista);
	} catch {
		// Ignorar si el almacenamiento no está disponible (modo privado/SSR).
	}
}

/** Formatea una fecha ISO en formato corto en español; vacío si falta o es inválida. */
export function formatearFechaNota(iso?: string): string {
	if (!iso) return "";
	const fecha = new Date(iso);
	if (Number.isNaN(fecha.getTime())) return "";
	const mismoAnio = fecha.getFullYear() === new Date().getFullYear();
	return (mismoAnio ? formatoMismoAnio : formatoOtroAnio).format(fecha);
}
