import type { DestinoTarea, EstadoTarea, PrioridadTarea } from "./Tarea";

export interface TareaDeTicket {
	id: number;
	titulo: string;
	estado: EstadoTarea;
	organizacionId: number | null;
}

/** Lo que `ticket` necesita de las tareas, siempre con los permisos de quien lo pide. */
export interface TareasTicket {
	/** `null` si no existe o no la ve. */
	ver: (usuarioId: number, id: number) => Promise<TareaDeTicket | null>;
	/** 404 si el destino no es de `organizacionId` o no lo ve; 403 sin permiso. */
	crear: (
		usuarioId: number,
		organizacionId: number,
		destino: DestinoTarea,
		datos: { titulo: string; contenido: string; prioridad: PrioridadTarea },
	) => Promise<number>;
}
