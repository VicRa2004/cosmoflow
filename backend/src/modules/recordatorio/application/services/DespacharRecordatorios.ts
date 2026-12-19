import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";

const LOTE_DESPACHO = 100;

/**
 * Busca recordatorios cuya `proximaOcurrencia` ya venció, calcula la siguiente
 * ocurrencia (o los marca como `terminado`), y publica `recordatorio.disparado`
 * en la misma transacción.
 */
export class DespacharRecordatorios {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly uow: UnitOfWork,
		private readonly eventBus: EventBus,
	) {}

	async ejecutar(ahora: Date = new Date()): Promise<number> {
		const pendientes = await this.repo.listarPendientesParaDespachar(
			ahora,
			LOTE_DESPACHO,
		);
		let despachados = 0;

		for (const candidato of pendientes) {
			await this.uow.ejecutar(async () => {
				const actual = await this.repo.buscarPorId(candidato.getId());
				if (!actual) return;
				const ejecucion = actual.getEjecucion();
				if (
					ejecucion.estado !== "activo" ||
					ejecucion.proximaOcurrencia === null ||
					ejecucion.proximaOcurrencia.getTime() > ahora.getTime()
				) {
					return;
				}

				const ocurrenciaDisparada = ejecucion.proximaOcurrencia;
				const datos = actual.getDatos();
				const usuarioIds =
					datos.organizacionId === null
						? [actual.getUsuarioId()]
						: datos.paraTodos
							? await this.repo.obtenerMiembrosOrganizacion(
									datos.organizacionId,
								)
							: [...datos.destinatarioIds];

				actual.registrarEnvio(ahora);
				await this.repo.actualizar(actual);

				if (usuarioIds.length > 0) {
					await this.eventBus.publish({
						eventName: "recordatorio.disparado",
						occurredOn: ahora,
						data: {
							recordatorioId: actual.getId(),
							usuarioId: actual.getUsuarioId(),
							ocurrenciaIso: ocurrenciaDisparada.toISOString(),
							titulo: datos.titulo,
							descripcion: datos.descripcion,
							organizacionId: datos.organizacionId,
							usuarioIds,
						},
					});
				}
				despachados++;
			});
		}

		return despachados;
	}
}
