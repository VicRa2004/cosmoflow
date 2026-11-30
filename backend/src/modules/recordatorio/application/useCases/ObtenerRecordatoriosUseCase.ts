import type { Paginacion } from "@/core/shared/domain/Paginacion";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import type { ObtenerRecordatoriosDto } from "../dtos/ObtenerRecordatoriosDto";
import type { RecordatorioDto } from "../dtos/RecordatorioDto";
import { RecordatorioMapper } from "../mappers/RecordatorioMapper";
import type { AccesoRecordatorio } from "../services/AccesoRecordatorio";

export class ObtenerRecordatoriosUseCase {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly acceso: AccesoRecordatorio,
	) {}

	async ejecutar(
		usuarioId: number,
		filtros: ObtenerRecordatoriosDto,
	): Promise<Paginacion<RecordatorioDto>> {
		if (filtros.organizacionId !== undefined) {
			await this.acceso.validarDestinatarios(
				usuarioId,
				filtros.organizacionId,
				true,
				[],
			);
		}
		const pagina = await this.repo.listarVisibles(usuarioId, filtros);
		const cacheAdmin = new Map<number, Promise<boolean>>();
		const esAdminDe = (orgId: number) => {
			let promesa = cacheAdmin.get(orgId);
			if (!promesa) {
				promesa = this.acceso.esAdmin(usuarioId, orgId);
				cacheAdmin.set(orgId, promesa);
			}
			return promesa;
		};

		const datos = await Promise.all(
			pagina.datos.map(async (r) => {
				const orgId = r.getOrganizacionId();
				const puedeEditar =
					orgId === null ||
					r.getUsuarioId() === usuarioId ||
					(await esAdminDe(orgId));
				return RecordatorioMapper.toDto(r, puedeEditar);
			}),
		);

		return { ...pagina, datos };
	}
}
