/** Aviso sin datos: el cliente vuelve a pedir lo de ese recurso con sus propios permisos. */
export interface Cambio {
	recurso: "tareas";
}

/** Envía un cambio a las conexiones abiertas de esos usuarios (las que no haya, se ignoran). */
export interface CanalCambios {
	enviar: (usuarioIds: number[], cambio: Cambio) => void;
}

/** Quién debe enterarse de que cambió una tarea, aunque ya esté borrada. */
export interface DestinatariosRepository {
	deTarea: (tareaId: number) => Promise<number[]>;
}
