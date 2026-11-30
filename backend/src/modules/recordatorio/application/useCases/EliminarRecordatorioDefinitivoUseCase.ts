import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class EliminarRecordatorioDefinitivoUseCase {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly acceso: AccesoRecordatorio,
	) {}

	async ejecutar(usuarioId: number, recordatorioId: number): Promise<void> {
		await this.acceso.exigirGestion(usuarioId, recordatorioId, true);
		await this.repo.eliminarDefinitivo(recordatorioId);
	}
}
