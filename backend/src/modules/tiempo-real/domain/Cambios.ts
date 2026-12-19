export type RecursoTiempoReal =
	"tareas" | "notificaciones" | "notas" | "recordatorios";

/** Aviso sin datos: el cliente vuelve a pedir lo de ese recurso con sus propios permisos. */
export interface Cambio {
	recurso: RecursoTiempoReal;
}

/** Envía un cambio a las conexiones abiertas de esos usuarios (las que no haya, se ignoran). */
export interface CanalCambios {
	enviar: (usuarioIds: number[], cambio: Cambio) => void;
}

/** Quién debe enterarse de que cambió un recurso, aunque ya esté borrado. */
export interface DestinatariosRepository {
	deTarea: (tareaId: number) => Promise<number[]>;
	deOrganizacion: (organizacionId: number) => Promise<number[]>;
	adminsDeOrganizacion: (organizacionId: number) => Promise<number[]>;
}
