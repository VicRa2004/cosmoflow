import type { Paginacion } from "@/core/shared/domain/Paginacion";
import type { Cliente } from "../Cliente";
import type { Miembro, TipoMiembro } from "../Miembro";
import type { Organizacion } from "../Organizacion";

export interface OrganizacionFiltros {
	pagina: number;
	limite: number;
	nombre?: string;
	/** `recientes`: en las que entró hace menos primero. Por defecto, por nombre. */
	orden?: "nombre" | "recientes";
}

/** Una organización vista por uno de sus miembros. */
export interface OrganizacionDelMiembro {
	organizacion: Organizacion;
	isAdmin: boolean;
	/** Unión de los permisos de sus roles vivos; ver `permisosEfectivos`. */
	permisos: string[];
}

/**
 * Las lecturas van acotadas a las organizaciones de las que `usuarioId` es miembro
 * interno (un cliente cuenta como ajeno, ADR 0009)
 * e ignoran las borradas: para quien no es miembro, la organización no existe (404, RN-90).
 */
export interface OrganizacionRepository {
	buscar: (
		usuarioId: number,
		filtros: OrganizacionFiltros,
	) => Promise<Paginacion<OrganizacionDelMiembro>>;
	buscarPorId: (
		usuarioId: number,
		id: number,
	) => Promise<OrganizacionDelMiembro | null>;
	/** Crea la organización con `adminId` como primer miembro y administrador (RN-10, RN-11). */
	crear: (data: Organizacion, adminId: number) => Promise<Organizacion>;
	actualizar: (data: Organizacion) => Promise<Organizacion>;
	/** `true` si el usuario vivo con ese email ya pertenece, como interno o cliente. */
	esMiembroPorEmail: (
		organizacionId: number,
		email: string,
	) => Promise<boolean>;
	/**
	 * No cambia el tipo de quien ya pertenece y devuelve el que queda. A un cliente
	 * le da además acceso a `proyectoIds`.
	 */
	agregarMiembro: (
		organizacionId: number,
		usuarioId: number,
		tipo: TipoMiembro,
		proyectoIds: number[],
	) => Promise<TipoMiembro>;
	/** Miembros internos con usuario vivo: el admin primero y luego por nombre. */
	buscarMiembros: (organizacionId: number) => Promise<Miembro[]>;
	/** `true` si todos son proyectos vivos de la organización. */
	sonProyectos: (
		organizacionId: number,
		proyectoIds: number[],
	) => Promise<boolean>;
	/** Clientes con usuario vivo y sus proyectos vivos, por nombre. */
	buscarClientes: (organizacionId: number) => Promise<Cliente[]>;
	/** `false` si no es cliente. */
	cambiarProyectosCliente: (
		organizacionId: number,
		usuarioId: number,
		proyectoIds: number[],
	) => Promise<boolean>;
	/** Borra su membresía y sus accesos; sus tickets se quedan. `false` si no es cliente. */
	revocarCliente: (
		organizacionId: number,
		usuarioId: number,
	) => Promise<boolean>;
	quitarMiembro: (organizacionId: number, usuarioId: number) => Promise<void>;
	/** Pasa el puesto de administrador de un miembro a otro (RN-11). */
	delegarAdministracion: (
		organizacionId: number,
		deUsuarioId: number,
		aUsuarioId: number,
	) => Promise<void>;
	/** Borrado lógico (`deletedAt`). */
	eliminar: (id: number) => Promise<void>;
}
