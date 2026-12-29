import type {
	EstadoTicket,
	FechasTicket,
	PrioridadTicket,
	TipoTicket,
} from "../Ticket";

export interface Referencia {
	id: number;
	nombre: string;
}

export interface Ticket extends FechasTicket {
	id: number;
	organizacionId: number;
	numero: number;
	titulo: string;
	descripcion: string;
	tipo: TipoTicket;
	prioridad: PrioridadTicket;
	estado: EstadoTicket;
	createdAt: Date;
	primeraRespuestaEn: Date | null;
	proyecto: Referencia | null;
	categoria: Referencia | null;
	creadoPor: Referencia | null;
	asignadoA: Referencia | null;
}

export interface NuevoTicket {
	organizacionId: number;
	numero: number;
	proyectoId?: number;
	categoriaId?: number;
	creadoPorId: number;
	titulo: string;
	descripcion?: string;
	tipo: TipoTicket;
	prioridad?: PrioridadTicket;
}

export interface CambiosTicket extends Partial<FechasTicket> {
	estado?: EstadoTicket;
	prioridad?: PrioridadTicket;
	categoriaId?: number | null;
	asignadoAId?: number | null;
	primeraRespuestaEn?: Date;
}

export interface FiltrosTicket {
	proyectoId?: number;
	estado?: EstadoTicket;
	prioridad?: PrioridadTicket;
	tipo?: TipoTicket;
	asignadoAId?: number;
	clienteId?: number;
	sinAsignar?: boolean;
	/** En el título y la descripción: los mensajes no se buscan. */
	busqueda?: string;
	numero?: number;
}

export interface AccesoCliente extends Referencia {
	proyectos: Referencia[];
	categorias: Referencia[];
}

/** Lo que limita a un cliente: los que abrió, generales o de proyectos a los que accede. */
export interface SoloDeCliente {
	creadoPorId: number;
	proyectoIds: number[];
}

export interface Mensaje {
	id: number;
	contenido: string;
	interno: boolean;
	createdAt: Date;
	autor: Referencia | null;
}

export interface EventoTicket {
	tipo: string;
	datos?: Record<string, string | number | null>;
}

export interface EventoRegistrado {
	id: number;
	tipo: string;
	datos: unknown;
	createdAt: Date;
	actor: Referencia | null;
}

export interface TicketRepository {
	/** Atómico: dos altas a la vez no repiten número. Llamar dentro de la transacción del alta. */
	reservarNumero: (organizacionId: number) => Promise<number>;
	crear: (datos: NuevoTicket) => Promise<number>;
	buscar: (
		organizacionId: number,
		id: number,
		soloDe?: SoloDeCliente,
	) => Promise<Ticket | null>;
	/** Los más recientes primero. */
	listar: (
		organizacionId: number,
		filtros: FiltrosTicket,
		pagina: number,
		limite: number,
		soloDe?: SoloDeCliente,
	) => Promise<{ datos: Ticket[]; total: number }>;
	actualizar: (id: number, cambios: CambiosTicket) => Promise<void>;
	mensajes: (ticketId: number, soloPublicos: boolean) => Promise<Mensaje[]>;
	buscarMensaje: (ticketId: number, id: number) => Promise<Mensaje | null>;
	crearMensaje: (datos: {
		ticketId: number;
		autorId: number;
		contenido: string;
		interno: boolean;
	}) => Promise<Mensaje>;
	registrarEventos: (
		ticketId: number,
		actorId: number | null,
		eventos: EventoTicket[],
	) => Promise<void>;
	eventos: (ticketId: number) => Promise<EventoRegistrado[]>;
	/** Sus proyectos (vivos) si es cliente de la organización (viva); si no, `null`. */
	proyectosDeCliente: (
		usuarioId: number,
		organizacionId: number,
	) => Promise<number[] | null>;
	/** Las organizaciones (vivas) donde es cliente, con lo que puede elegir en un ticket. */
	accesosDeCliente: (usuarioId: number) => Promise<AccesoCliente[]>;
	proyectoBorrado: (id: number) => Promise<boolean>;
	/** Las activas, por nombre. */
	categorias: (organizacionId: number) => Promise<Referencia[]>;
	/** Pone en cola los cambios de categorías hasta el commit: sin nombres repetidos. */
	bloquearCategorias: (organizacionId: number) => Promise<void>;
	crearCategoria: (
		organizacionId: number,
		nombre: string,
	) => Promise<Referencia>;
	renombrarCategoria: (id: number, nombre: string) => Promise<void>;
	borrarCategoria: (id: number) => Promise<void>;
	esInterno: (usuarioId: number, organizacionId: number) => Promise<boolean>;
	existeCategoria: (organizacionId: number, id: number) => Promise<boolean>;
	tareaIds: (ticketId: number) => Promise<number[]>;
	/** `false` si ya estaba vinculada. */
	vincular: (
		organizacionId: number,
		ticketId: number,
		tareaId: number,
	) => Promise<boolean>;
	desvincular: (ticketId: number, tareaId: number) => Promise<boolean>;
	/** Ids de los `resuelto` desde antes de `antesDe`. */
	resueltosAntesDe: (antesDe: Date) => Promise<number[]>;
	/** Condicional, para que dos réplicas no lo cierren dos veces. */
	cerrarSiResuelto: (
		id: number,
		antesDe: Date,
		ahora: Date,
	) => Promise<boolean>;
}
