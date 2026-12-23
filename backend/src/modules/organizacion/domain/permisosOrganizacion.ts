/**
 * Catálogo fijo de permisos dentro de una organización (RN-17, decisión 19 de Dudas).
 * Los roles solo pueden combinar estos; el administrador los tiene todos.
 * Borrar uno de aquí lo retira de todos los roles sin migración: se filtra al leer.
 */
export const PERMISOS_ORGANIZACION = [
	"organizacion:editar",
	"miembros:invitar",
	"miembros:expulsar",
	"roles:gestionar",
	"equipos:crear",
	"equipos:editar",
	"equipos:eliminar",
	"proyectos:crear",
	"proyectos:editar",
	"proyectos:eliminar",
	"tags:gestionar",
	"plantillas:gestionar",
	/** Reasignar responsables y revisor en cualquier tarea de la organización, equipos incluidos. */
	"tareas:asignar",
	"tickets:ver",
	"tickets:gestionar",
	"tickets:configurar",
	"clientes:invitar",
] as const;

export type PermisoOrganizacion = (typeof PERMISOS_ORGANIZACION)[number];

/**
 * Lo que puede hacer un cliente. Es fijo y va aparte del catálogo: ningún rol puede
 * darlo ni un cliente puede tener roles (ADR 0009). Los aplica la API de tickets (#424).
 */
export const PERMISOS_CLIENTE = [
	"tickets:crear",
	"tickets:ver_propios",
	"tickets:comentar",
] as const;

/** Plantillas que el admin copia y ajusta al crear un rol (RN-17). */
export const PLANTILLAS_ROL: {
	nombre: string;
	permisos: PermisoOrganizacion[];
}[] = [
	{
		nombre: "Editor",
		permisos: [
			"equipos:crear",
			"equipos:editar",
			"equipos:eliminar",
			"proyectos:crear",
			"proyectos:editar",
			"proyectos:eliminar",
			"tags:gestionar",
			"plantillas:gestionar",
		],
	},
	// Solo ver: ser miembro ya da lectura.
	{ nombre: "Lector", permisos: [] },
];

const CATALOGO = new Set<string>(PERMISOS_ORGANIZACION);

export const esPermisoOrganizacion = (p: string): p is PermisoOrganizacion =>
	CATALOGO.has(p);

/** Lo que puede hacer un miembro: todo si es admin; si no, la unión de sus roles. */
export function permisosEfectivos(miembro: {
	isAdmin: boolean;
	permisos: string[];
}): PermisoOrganizacion[] {
	if (miembro.isAdmin) return [...PERMISOS_ORGANIZACION];
	return PERMISOS_ORGANIZACION.filter((p) => miembro.permisos.includes(p));
}

/** Contra la autoescalada: solo se reparten permisos que uno ya tiene (el admin, todos). */
export const puedeRepartir = (
	propios: PermisoOrganizacion[],
	permisos: readonly string[],
): boolean =>
	permisos.every((p) => !esPermisoOrganizacion(p) || propios.includes(p));
