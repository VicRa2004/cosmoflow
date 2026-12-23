/**
 * Imagen enlazada desde el markdown de tareas y notas o, con `tareaId`/`notaId`,
 * archivo adjunto a una de ellas. Su contenido no cambia.
 */
export interface Adjunto {
	id: number;
	usuarioId: number;
	/** Clave en el `Almacenamiento` (la genera el backend). */
	clave: string;
	tipo: string;
	bytes: number;
	/** Compartido con una organización, equipo o proyecto: también lo ven sus miembros. */
	organizacionId: number | null;
	equipoId: number | null;
	proyectoId: number | null;
	tareaId: number | null;
	notaId: number | null;
	/** Archivo de un ticket (y, si va en un mensaje, de cuál): solo por sus rutas. */
	ticketId?: number | null;
	ticketMensajeId?: number | null;
	/** Nombre original (solo en los archivos). */
	nombre: string | null;
}

export type AmbitoAdjunto =
	{ organizacionId: number } | { equipoId: number } | { proyectoId: number };
