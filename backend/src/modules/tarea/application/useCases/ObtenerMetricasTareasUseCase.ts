import { ContextoNoEncontradoError } from "../../domain/error/ContextoNoEncontradoError";
import {
	calcularMetricas,
	type FiltroMetricas,
	type MetricasTareas,
} from "../../domain/metricas";
import type { MetricasTareaRepository } from "../../domain/repository/MetricasTareaRepository";
import type { ContextosTarea } from "../services/ContextosTarea";

/** Métricas de una organización (404 si no es miembro) o, sin ella, las del propio usuario. */
export class ObtenerMetricasTareasUseCase {
	constructor(
		private readonly contextos: ContextosTarea,
		private readonly metricas: MetricasTareaRepository,
	) {}

	async ejecutar(
		usuarioId: number,
		filtro: FiltroMetricas,
		ahora = new Date(),
	): Promise<MetricasTareas> {
		const { organizacionId } = filtro;
		if (
			organizacionId !== undefined &&
			!(await this.contextos.de(usuarioId, { organizacionId }))
		) {
			throw new ContextoNoEncontradoError();
		}
		return calcularMetricas(
			await this.metricas.buscar(usuarioId, filtro),
			ahora,
		);
	}
}
