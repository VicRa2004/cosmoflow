import type { Adjunto } from "../Adjunto";
import type { CompartirAdjuntos } from "../CompartirAdjuntos";
import type { DestinoArchivo } from "../DestinoArchivo";

/** Archivo de una tarea o nota con quién lo subió y cuándo. */
export type Archivo = Adjunto & {
	createdAt: Date;
	autor: { id: number; nombre: string };
};

export interface AdjuntoRepository extends CompartirAdjuntos {
	crear: (datos: Omit<Adjunto, "id">) => Promise<Adjunto>;
	/** Sin filtrar por dueño: quién lo ve lo decide `ObtenerAdjuntoUseCase`. */
	buscarPorId: (id: number) => Promise<Adjunto | null>;
	buscarArchivo: (id: number) => Promise<Archivo | null>;
	/** Los más recientes primero. */
	listarArchivos: (destino: DestinoArchivo) => Promise<Archivo[]>;
	/** Con `soloPublicos` (cliente), sin los de notas internas. Recientes primero. */
	listarDeTicket: (
		ticketId: number,
		soloPublicos: boolean,
		id?: number,
	) => Promise<Archivo[]>;
	/**
	 * Subidos antes de `antesDe` que no están adjuntos a una tarea o nota ni los enlaza
	 * ninguna (tampoco las de la papelera, que aún se pueden restaurar). Como mucho `limite`.
	 */
	buscarHuerfanos: (
		antesDe: Date,
		limite: number,
	) => Promise<{ id: number; clave: string }[]>;
	eliminar: (id: number) => Promise<void>;
	/** Al eliminar el equipo o proyecto, sus adjuntos pasan a la organización. */
	pasarAOrganizacion: (
		organizacionId: number,
		grupo: { equipoId: number } | { proyectoId: number },
	) => Promise<void>;
}
