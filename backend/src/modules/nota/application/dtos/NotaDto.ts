import type { DatosNota } from "../../domain/Nota";

export interface NotaDto extends Omit<DatosNota, "sobre"> {
	id: number;
	isCifrada: boolean;
	/** Solo en el detalle, no en los listados. */
	sobre?: DatosNota["sobre"];
	/** Las personales, `null`. */
	organizacionId: number | null;
	proyectoId: number | null;
	/** ISO 8601 de la última edición. */
	updatedAt: string;
	/** ISO 8601 de su creación. */
	createdAt: string;
	/** Versión optimista: se incrementa en cada actualización. */
	version: number;
}
