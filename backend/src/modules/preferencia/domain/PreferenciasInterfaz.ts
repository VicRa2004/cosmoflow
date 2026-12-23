export const ESCALAS = ["pequeno", "normal", "grande"] as const;
/** Solo fuentes que ya trae la app (Inter) o el sistema: nada que descargar. */
export const FUENTES_MARKDOWN = ["inter", "sistema", "serif", "mono"] as const;
export const INTERLINEADOS = ["compacto", "normal", "amplio"] as const;
export const COLORES_MARKDOWN = ["suave", "intenso"] as const;
/** Fechas, de la más reciente a la más antigua; nombre, alfabético. */
export const ORDENES_NOTAS = ["nombre", "creada", "modificada"] as const;

export interface PreferenciasInterfaz {
	/** Tamaño de toda la interfaz. */
	tamanoInterfaz: (typeof ESCALAS)[number];
	markdownFuente: (typeof FUENTES_MARKDOWN)[number];
	markdownTamano: (typeof ESCALAS)[number];
	markdownInterlineado: (typeof INTERLINEADOS)[number];
	markdownColor: (typeof COLORES_MARKDOWN)[number];
	/** «Nueva» en Pendientes ofrece también notas. */
	pendientesNotas: boolean;
	/** Organizaciones en «Nueva» de Pendientes; `null` = 20 sin notas, 10 con notas. */
	pendientesOrganizaciones: number | null;
	/** Orden de notas y carpetas en el explorador; las fijadas siempre arriba. */
	ordenNotas: (typeof ORDENES_NOTAS)[number];
	/** Proyectos fijados en el menú lateral por organización (id → ids de proyecto). */
	proyectosFijados: Record<string, number[]>;
	/** Nieve, luces y saludo de fiestas (del 1 de diciembre al 12 de enero). */
	decoracionNavidena: boolean;
}

/** Proyectos fijados como máximo por organización. */
export const MAX_PROYECTOS_FIJADOS = 5;

/**
 * Los fijados que el usuario ve: por organización, solo proyectos que aún puede ver y
 * como máximo `MAX_PROYECTOS_FIJADOS`. `visibles`: id de proyecto → su organización.
 */
export function fijadosMostrados(
	fijados: PreferenciasInterfaz["proyectosFijados"],
	visibles: ReadonlyMap<number, number>,
): PreferenciasInterfaz["proyectosFijados"] {
	return Object.fromEntries(
		Object.entries(fijados).map(([organizacionId, ids]) => [
			organizacionId,
			ids
				.filter((id) => visibles.get(id) === Number(organizacionId))
				.slice(0, MAX_PROYECTOS_FIJADOS),
		]),
	);
}

/**
 * Lo que se guarda al reemplazar los fijados. El cliente solo conoce los mostrados, así
 * que los ocultos (papelera, sin acceso, por encima del máximo) se conservan detrás de
 * los enviados: no ocupan cupo y vuelven si hay sitio.
 */
export function combinarFijados(
	guardados: PreferenciasInterfaz["proyectosFijados"],
	enviados: PreferenciasInterfaz["proyectosFijados"],
	visibles: ReadonlyMap<number, number>,
): PreferenciasInterfaz["proyectosFijados"] {
	const mostrados = fijadosMostrados(guardados, visibles);
	const organizaciones = new Set([
		...Object.keys(guardados),
		...Object.keys(enviados),
	]);
	return Object.fromEntries(
		[...organizaciones].map((organizacionId) => {
			const nuevos = (enviados[organizacionId] ?? []).filter(
				(id) => visibles.get(id) === Number(organizacionId),
			);
			const ocultos = (guardados[organizacionId] ?? []).filter(
				(id) =>
					!nuevos.includes(id) && !mostrados[organizacionId]?.includes(id),
			);
			return [organizacionId, [...new Set([...nuevos, ...ocultos])]];
		}),
	);
}

export const PREFERENCIAS_PREDETERMINADAS: PreferenciasInterfaz = {
	tamanoInterfaz: "normal",
	markdownFuente: "inter",
	markdownTamano: "normal",
	markdownInterlineado: "normal",
	markdownColor: "suave",
	pendientesNotas: false,
	pendientesOrganizaciones: null,
	ordenNotas: "nombre",
	proyectosFijados: {},
	decoracionNavidena: true,
};
