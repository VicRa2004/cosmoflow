export interface EncabezadoNota {
	nivel: number;
	texto: string;
	/** Índice secuencial (0..n-1) entre los encabezados del documento. */
	indice: number;
}

export interface EstadisticasNota {
	palabras: number;
	caracteres: number;
	minutosLectura: number;
}

const PALABRAS_POR_MINUTO = 200;

function limpiarTextoInline(texto: string): string {
	return texto
		.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
		.replace(/\[\[([^[\]|]+)\|([^[\]]+)\]\]/g, "$2")
		.replace(/\[\[([^[\]|#^]+)(?:[#^][^[\]|]*)?\]\]/g, "$1")
		.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
		.replace(/<br\s*\/?>/gi, " ")
		.replace(/[`*_~]/g, "")
		.trim();
}

/** Cuenta palabras reales (sin sintaxis markdown), caracteres y tiempo estimado de lectura. */
export function calcularEstadisticasNota(markdown: string): EstadisticasNota {
	const textoLimpio = markdown
		.replace(/```[\s\S]*?```/g, (bloque) =>
			bloque.replace(/^```[^\n]*\n?|\n?```$/g, " "),
		)
		.replace(
			/^[ \t]*(?:#{1,6}|>|-|\*|\+|\d+\.)[ \t]+(?:\[[ xX]\][ \t]+)?/gm,
			"",
		)
		.replace(/^[-:| \t]+$/gm, " ");

	const plano = limpiarTextoInline(textoLimpio);
	const palabras = plano ? plano.split(/\s+/).filter(Boolean).length : 0;
	const caracteres = plano.replace(/\s+/g, " ").length;
	const minutosLectura =
		palabras === 0 ? 0 : Math.max(1, Math.ceil(palabras / PALABRAS_POR_MINUTO));
	return { palabras, caracteres, minutosLectura };
}

/** Extrae el esquema de encabezados de una nota ignorando los bloques de código. */
export function extraerEncabezados(markdown: string): EncabezadoNota[] {
	const lineas = markdown.split(/\r?\n/);
	const encabezados: EncabezadoNota[] = [];
	let enCodigo = false;
	for (const linea of lineas) {
		if (/^[ \t]*(?:```|~~~)/.test(linea)) {
			enCodigo = !enCodigo;
			continue;
		}
		if (enCodigo) continue;
		const coincidencia = linea.match(/^(#{1,6})\s+(.+?)\s*#*$/);
		if (!coincidencia) continue;
		const texto = limpiarTextoInline(coincidencia[2]);
		if (!texto) continue;
		encabezados.push({
			nivel: coincidencia[1].length,
			texto,
			indice: encabezados.length,
		});
	}
	return encabezados;
}
