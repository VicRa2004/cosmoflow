import type {
	EstadoTicket,
	PrioridadTicket,
	TipoTicket,
} from "../../domain/Ticket";
import type { Referencia } from "../../domain/repository/TicketRepository";

export interface TicketDto {
	id: number;
	organizacionId: number;
	numero: number;
	titulo: string;
	descripcion: string;
	tipo: TipoTicket;
	prioridad: PrioridadTicket;
	estado: EstadoTicket;
	proyecto: Referencia | null;
	createdAt: string;
	resueltoEn: string | null;
	cerradoEn: string | null;
	// Solo para el equipo: al cliente ni se le envían.
	categoria?: Referencia | null;
	creadoPor?: Referencia | null;
	asignadoA?: Referencia | null;
	primeraRespuestaEn?: string | null;
}

export interface MensajeTicketDto {
	id: number;
	contenido: string;
	createdAt: string;
	/** Solo el nombre. */
	autor: string | null;
	esPropio: boolean;
	/** Solo para el equipo. */
	interno?: boolean;
}

export interface DetalleTicketDto extends TicketDto {
	mensajes: MensajeTicketDto[];
	/** Solo para el equipo. */
	eventos?: {
		id: number;
		tipo: string;
		datos: unknown;
		createdAt: string;
		actor: Referencia | null;
	}[];
	/** Solo para el equipo: las vinculadas que puede ver. */
	tareas?: { id: number; titulo: string; estado: string }[];
}

export interface ArchivoTicketDto {
	id: number;
	nombre: string;
	tipo: string;
	bytes: number;
	url: string;
	mensajeId: number | null;
	autor: string;
	createdAt: string;
}

export interface CrearTicketDto {
	titulo: string;
	descripcion?: string;
	tipo: TipoTicket;
	prioridad?: PrioridadTicket;
	proyectoId?: number;
	/** Solo el equipo, y obligatorio: en nombre de quién. */
	clienteId?: number;
	/** Solo el equipo. */
	categoriaId?: number;
}

export interface ActualizarTicketDto {
	estado?: EstadoTicket;
	prioridad?: PrioridadTicket;
	categoriaId?: number | null;
	asignadoAId?: number | null;
}
