import { ContextoNoEncontradoError } from "../../domain/error/ContextoNoEncontradoError";
import type {
	ActividadOrganizacion,
	ActividadTareaRepository,
} from "../../domain/repository/ActividadTareaRepository";
import type { ContextosTarea } from "../services/ContextosTarea";

/** Actividad reciente de las tareas de una organización que el usuario ve; 404 si no es miembro. */
export class ObtenerActividadOrganizacionUseCase {
	constructor(
		private readonly contextos: ContextosTarea,
		private readonly actividad: ActividadTareaRepository,
	) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		opciones: { antesDe?: number; limite: number },
	): Promise<ActividadOrganizacion> {
		if (!(await this.contextos.de(usuarioId, { organizacionId }))) {
			throw new ContextoNoEncontradoError();
		}
		return this.actividad.listarOrganizacion(
			usuarioId,
			organizacionId,
			opciones,
		);
	}
}
