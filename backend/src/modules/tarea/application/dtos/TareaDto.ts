import type {
	DatosTarea,
	DependenciaTarea,
	UbicacionTarea,
} from "../../domain/Tarea";

export interface SubtareaDto {
	id: number;
	titulo: string;
	completada: boolean;
}

export interface TareaDto
	extends Omit<DatosTarea, "subtareas">,
		UbicacionTarea {
	id: number;
	subtareas: SubtareaDto[];
	responsableIds: number[];
	/** Responsable → quien lo asignó; sin entrada en las asignaciones antiguas. */
	asignadoPor: Record<number, number>;
	/** Quienes aprueban o devuelven la tarea en revisión. */
	revisorIds: number[];
	/** @deprecated la primera de `dependeDeIds`, para clientes antiguos. */
	dependeDeId: number | null;
	/** Las de `dependeDeIds` con su título y estado. */
	dependencias: DependenciaTarea[];
	/** Alguna dependencia sin completar ni cancelar: no se puede empezar ni completar. */
	bloqueada: boolean;
	/** Versión optimista: se incrementa en cada actualización. */
	version: number;
}
