export interface ArchivoTicket {
	id: number;
	nombre: string;
	tipo: string;
	bytes: number;
	/** `null`: del ticket, no de un mensaje. */
	mensajeId: number | null;
	autor: { id: number; nombre: string };
	createdAt: Date;
}

/**
 * Archivos de un ticket, para el módulo `ticket`: él decide quién puede; aquí se
 * guardan, listan y borran. `soloPublicos` deja fuera los de notas internas.
 */
export interface ArchivosTicket {
	subir: (
		usuarioId: number,
		destino: { ticketId: number; ticketMensajeId?: number },
		archivo: { nombre: string; datos: Uint8Array },
	) => Promise<ArchivoTicket>;
	listar: (ticketId: number, soloPublicos: boolean) => Promise<ArchivoTicket[]>;
	/** 404 si no es de ese ticket o no se puede ver. */
	descargar: (
		ticketId: number,
		id: number,
		soloPublicos: boolean,
	) => Promise<{
		datos: Uint8Array<ArrayBuffer>;
		tipo: string;
		nombre: string;
	}>;
	/** Con `soloDe`, 404 si lo subió otro. */
	eliminar: (
		ticketId: number,
		id: number,
		soloPublicos: boolean,
		soloDe?: number,
	) => Promise<void>;
}
