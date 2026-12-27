import type { AlcanceToken } from "../api/authApi";

export interface AreaTokenConfig {
	readonly clave:
		| "tareas"
		| "notas"
		| "releases"
		| "tickets"
		| "recordatorios"
		| "notificaciones"
		| "organizaciones"
		| "busqueda"
		| "metricas";
	readonly nombre: string;
	readonly soloLectura?: boolean;
}

export const AREAS_TOKEN: readonly AreaTokenConfig[] = [
	{ clave: "tareas", nombre: "Tareas, tags y plantillas" },
	{ clave: "notas", nombre: "Notas y carpetas" },
	{ clave: "releases", nombre: "Releases y builds" },
	{ clave: "tickets", nombre: "Tickets de soporte" },
	{ clave: "recordatorios", nombre: "Recordatorios" },
	{ clave: "notificaciones", nombre: "Notificaciones" },
	{ clave: "organizaciones", nombre: "Organizaciones, equipos y proyectos" },
	{ clave: "busqueda", nombre: "Búsqueda global", soloLectura: true },
	{ clave: "metricas", nombre: "Métricas y estadísticas", soloLectura: true },
];

export type AreaToken = AreaTokenConfig["clave"];
export type NivelAreaToken = "" | "leer" | "escribir";

export interface PresetAlcances {
	readonly id: string;
	readonly nombre: string;
	readonly descripcion: string;
	readonly alcances: readonly AlcanceToken[];
}

export const PRESETS_ALCANCES: readonly PresetAlcances[] = [
	{
		id: "solo_lectura",
		nombre: "Solo lectura",
		descripcion: "Consulta todas las áreas sin poder modificar nada.",
		alcances: [
			"tareas:leer",
			"notas:leer",
			"releases:leer",
			"tickets:leer",
			"recordatorios:leer",
			"notificaciones:leer",
			"organizaciones:leer",
			"busqueda:leer",
			"metricas:leer",
		],
	},
	{
		id: "asistente",
		nombre: "Asistente de tareas y notas",
		descripcion:
			"Gestiona tareas y notas, lee organizaciones, busca y consulta métricas.",
		alcances: [
			"tareas:escribir",
			"notas:escribir",
			"organizaciones:leer",
			"busqueda:leer",
			"metricas:leer",
		],
	},
	{
		id: "ci_releases",
		nombre: "CI de Releases",
		descripcion: "Crea releases y sube artefactos sin tocar tareas ni notas.",
		alcances: ["releases:escribir", "organizaciones:leer"],
	},
	{
		id: "soporte",
		nombre: "Soporte (Tickets)",
		descripcion: "Gestiona tickets de soporte y consulta tareas y proyectos.",
		alcances: ["tickets:escribir", "tareas:leer", "organizaciones:leer"],
	},
];

/** Escribir incluye leer (así lo comprueba el backend). */
export function nivelDeArea(
	alcances: readonly AlcanceToken[],
	area: AreaToken,
): NivelAreaToken {
	if (alcances.includes(`${area}:escribir` as AlcanceToken)) return "escribir";
	if (alcances.includes(`${area}:leer` as AlcanceToken)) return "leer";
	return "";
}

export function nivelesDesdeAlcances(
	alcances: readonly AlcanceToken[],
): Record<AreaToken, NivelAreaToken> {
	return Object.fromEntries(
		AREAS_TOKEN.map(({ clave }) => [clave, nivelDeArea(alcances, clave)]),
	) as Record<AreaToken, NivelAreaToken>;
}

export function alcancesDesdeNiveles(
	niveles: Record<AreaToken, NivelAreaToken>,
): AlcanceToken[] {
	return AREAS_TOKEN.flatMap(({ clave, soloLectura }) => {
		const nivel = niveles[clave];
		if (!nivel) return [];
		if (soloLectura && nivel === "escribir") {
			return [`${clave}:leer` as AlcanceToken];
		}
		return [`${clave}:${nivel}` as AlcanceToken];
	});
}

export function coincidePreset(
	alcances: readonly AlcanceToken[],
	preset: PresetAlcances,
): boolean {
	if (alcances.length !== preset.alcances.length) return false;
	const conjunto = new Set(alcances);
	return preset.alcances.every((a) => conjunto.has(a));
}

export function resumirAlcances(
	alcances: readonly AlcanceToken[] | null,
): string {
	if (alcances === null) return "acceso completo";
	const preset = PRESETS_ALCANCES.find((p) => coincidePreset(alcances, p));
	if (preset) return preset.nombre;
	return `${alcances.length} ${alcances.length === 1 ? "permiso limitado" : "permisos limitados"}`;
}
