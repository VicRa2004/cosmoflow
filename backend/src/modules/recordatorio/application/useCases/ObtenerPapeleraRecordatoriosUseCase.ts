import type { Paginacion } from "@/core/shared/domain/Paginacion";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { RecordatorioDto } from "../dtos/RecordatorioDto";
import { RecordatorioMapper } from "../mappers/RecordatorioMapper";

/** Días que un recordatorio pasa en la papelera antes de borrarse del todo. */
export const DIAS_PAPELERA_RECORDATORIOS = 30;

export class ObtenerPapeleraRecordatoriosUseCase {
	constructor(private readonly repo: RecordatorioRepository) {}

	async ejecutar(
		usuarioId: number,
		paginacion: { pagina: number; limite: number },
	): Promise<Paginacion<RecordatorioDto>> {
		const resultado = await this.repo.listarPapelera(usuarioId, paginacion);
		return {
			...resultado,
			datos: resultado.datos.map((r) => RecordatorioMapper.toDto(r, true)),
		};
	}
}
