import type { EstadoRecordatorio } from "../../domain/Recordatorio";

export interface ObtenerRecordatoriosDto {
	pagina: number;
	limite: number;
	ambito?: "personal" | "organizacion";
	organizacionId?: number;
	estado?: EstadoRecordatorio;
}
