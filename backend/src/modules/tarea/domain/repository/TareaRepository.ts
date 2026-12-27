import type { Paginacion } from "@/core/shared/domain/Paginacion";
import type {
	DestinoTarea,
	EstadoTarea,
	OrdenTareas,
	PrioridadTarea,
	Tarea,
} from "../Tarea";

export interface TareaFiltros {
	pagina: number;
	limite: number;
	/** Texto en el título, sin distinguir mayúsculas. */
	busqueda?: string;
	/** Uno o varios estados (OR). */
	estado?: EstadoTarea | EstadoTarea[];
	/** Una o varias prioridades (OR). */
	prioridad?: PrioridadTarea | PrioridadTarea[];
	/** Uno o varios tags (AND — intersección). */
	tagId?: number | number[];
	fijada?: boolean;
	/** Las que tienen a este usuario entre sus responsables. */
	responsableId?: number;
	/** `true`: al menos una dependencia sin resolver; `false`: sin bloqueos. */
	bloqueada?: boolean;
	/** `true`: sin responsables asignados. */
	sinAsignar?: boolean;
	venceDesde?: string;
	venceHasta?: string;
	/** Tareas creadas o modificadas desde esta fecha (sincronización incremental). */
	actualizadaDesde?: Date;
	/** `false` omite leer el contenido Markdown de la BD (proyección ligera). */
	incluirContenido?: boolean;
	orden?: OrdenTareas;
}

/**
 * Las personales de un usuario, las que tiene asignadas, las que asignó a otros
 * (que aún ve) o las que esperan su revisión (opcionalmente acotadas a una
 * organización, equipo o proyecto), o las de una organización (sin equipo ni
 * proyecto), equipo o proyecto.
 */
export type AmbitoTareas =
	| { usuarioId: number }
	| { responsableId: number; en?: DestinoTarea }
	| { asignadorId: number; en?: DestinoTarea }
	| { revisorId: number; en?: DestinoTarea }
	| { organizacionId: number }
	| { equipoId: number }
	| { proyectoId: number };

/** Recuento de las tareas vivas de una organización, equipo o proyecto. */
export interface EstadisticasTareas {
	total: number;
	porEstado: Record<EstadoTarea, number>;
	/** Solo las abiertas (pendientes y en progreso). */
	abiertasPorPrioridad: Record<PrioridadTarea, number>;
	/** Abiertas con vencimiento anterior a hoy. */
	vencidas: number;
	porResponsable: {
		usuarioId: number;
		abiertas: number;
		completadas: number;
	}[];
}

/** Un equipo o un proyecto concreto. */
export type GrupoTareas = { equipoId: number } | { proyectoId: number };

/** Dónde vive una tarea para filtrar la vista de pendientes. */
export type TipoDestinoPendiente =
	"personal" | "organizacion" | "equipo" | "proyecto";

export interface PendientesFiltros {
	pagina: number;
	limite: number;
	sinRevision?: boolean;
	todas?: boolean;
	venceDesde?: string;
	venceHasta?: string;
	sinFecha?: boolean;
	tipo?: TipoDestinoPendiente;
	organizacionId?: number;
	equipoId?: number;
	proyectoId?: number;
	prioridad?: PrioridadTarea;
	estado?: "pendiente" | "en_progreso";
	tagId?: number;
	incluirContenido?: boolean;
}

/**
 * Las lecturas ignoran las borradas. Quién puede ver cada tarea lo decide la
 * aplicación (`buscarTareaVisible`): aquí no hay filtro por usuario en `buscarPorId`.
 */
export interface TareaRepository {
	buscar: (
		ambito: AmbitoTareas,
		filtros: TareaFiltros,
	) => Promise<Paginacion<Tarea>>;
	/**
	 * Pendientes, en progreso y en revisión (RN-43; `sinRevision`, sin las en revisión)
	 * personales del usuario y en las que es responsable (con `todas`, todo lo que
	 * ve: también lo de sus organizaciones, equipos y proyectos): vencimiento más próximo
	 * primero, sin fecha al final; a igual fecha, más prioridad primero.
	 */
	buscarPendientes: (
		usuarioId: number,
		filtros: PendientesFiltros,
	) => Promise<Paginacion<Tarea>>;
	/**
	 * Todo lo que el usuario ve (personales, de sus organizaciones, equipos y
	 * proyectos, y las asignadas) cuyo día —vencimiento o, sin él, inicio— cae
	 * entre `desde` y `hasta` (AAAA-MM-DD, incluidos).
	 */
	buscarCalendario: (
		usuarioId: number,
		desde: string,
		hasta: string,
	) => Promise<Tarea[]>;
	contar: (
		ambito: { organizacionId: number } | GrupoTareas,
	) => Promise<EstadisticasTareas>;
	buscarPorId: (id: number) => Promise<Tarea | null>;
	/** Las borradas que el usuario aún vería, las borradas más recientemente primero. */
	buscarPapelera: (
		usuarioId: number,
		paginacion: { pagina: number; limite: number },
	) => Promise<Paginacion<Tarea>>;
	/** Solo si está borrada (en la papelera). */
	buscarEliminadaPorId: (id: number) => Promise<Tarea | null>;
	restaurar: (id: number) => Promise<void>;
	/** Borrado físico: responsables, tags y menciones caen en cascada. */
	eliminarDefinitivo: (id: number) => Promise<void>;
	/** Borra físicamente las que llevan en la papelera desde antes de `antesDe`. */
	purgarEliminadas: (antesDe: Date) => Promise<number>;
	/** `true` si todos son tags vivos (no borrados) de ese dueño. */
	sonTagsDe: (
		dueno: { usuarioId: number } | { organizacionId: number },
		tagIds: number[],
	) => Promise<boolean>;
	/** Bloquea la fila en la transacción en curso para serializar validaciones optimistas. */
	bloquear?: (id: number) => Promise<void>;
	crear: (data: Tarea) => Promise<Tarea>;
	actualizar: (data: Tarea) => Promise<Tarea>;
	/** Borrado lógico (`deletedAt`). */
	eliminar: (id: number) => Promise<void>;
	/** Al eliminar el equipo o proyecto, sus tareas quedan en la organización. */
	pasarAOrganizacion: (grupo: GrupoTareas) => Promise<void>;
	/**
	 * Quita como responsables a quienes ya no ven la tarea (RN-23). Con un equipo, en
	 * sus tareas y en las de los proyectos en los que está.
	 */
	depurarResponsables: (grupo: GrupoTareas) => Promise<void>;
}
