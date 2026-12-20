import type { FiltroMetricas, TareaMetrica } from "../metricas";

export interface MetricasTareaRepository {
	/**
	 * Tareas que el usuario ve dentro del filtro: las abiertas y las completadas en el
	 * periodo. Sin `organizacionId`, sus personales y en las que es responsable.
	 */
	buscar(usuarioId: number, filtro: FiltroMetricas): Promise<TareaMetrica[]>;
}
