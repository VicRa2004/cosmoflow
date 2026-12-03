import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class RestaurarRecordatorioUseCase {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly acceso: AccesoRecordatorio,
		private readonly uow: UnitOfWork,
	) {}

	async ejecutar(
		usuarioId: number,
		recordatorioId: number,
		ahora: Date = new Date(),
	): Promise<void> {
		const recordatorio = await this.acceso.exigirGestion(
			usuarioId,
			recordatorioId,
			true,
		);
		const cambioEstado = recordatorio.sincronizarAlRestaurar(ahora);
		await this.uow.ejecutar(async () => {
			await this.repo.restaurar(recordatorioId);
			if (cambioEstado) {
				await this.repo.actualizar(recordatorio);
			}
		});
	}
}
