import type { AccesoOrganizacion } from "@/modules/organizacion";
import { RecordatorioInvalidoError } from "../../domain/error/RecordatorioInvalidoError";
import { RecordatorioNoEncontradoError } from "../../domain/error/RecordatorioNoEncontradoError";
import { RecordatorioPermisoError } from "../../domain/error/RecordatorioPermisoError";
import type { Recordatorio } from "../../domain/Recordatorio";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";

/**
 * Reglas de visibilidad y permiso de edición sobre recordatorios personales y de organización:
 * - Personal: solo su dueño ve y gestiona.
 * - Organización:
 *   - Cualquier miembro puede crear.
 *   - Ven: destinatarios (`paraTodos` o `destinatarioIds`), creador y admins.
 *   - Editan/pausan/activan/borran/restauran: solo creador o admins.
 */
export class AccesoRecordatorio {
	constructor(
		private readonly repo: RecordatorioRepository,
		private readonly accesoOrg: AccesoOrganizacion,
	) {}

	async exigirLectura(
		usuarioId: number,
		recordatorioId: number,
	): Promise<{ recordatorio: Recordatorio; puedeEditar: boolean }> {
		const recordatorio = await this.repo.buscarPorId(recordatorioId);
		if (!recordatorio) throw new RecordatorioNoEncontradoError();

		const orgId = recordatorio.getOrganizacionId();
		if (orgId === null) {
			if (recordatorio.getUsuarioId() !== usuarioId) {
				throw new RecordatorioNoEncontradoError();
			}
			return { recordatorio, puedeEditar: true };
		}

		await this.accesoOrg.exigir(usuarioId, orgId);
		const esCreador = recordatorio.getUsuarioId() === usuarioId;
		const esAdmin = await this.accesoOrg.esAdmin(usuarioId, orgId);
		const puedeEditar = esCreador || esAdmin;
		const datos = recordatorio.getDatos();
		const esDestinatario =
			datos.paraTodos || datos.destinatarioIds.includes(usuarioId);

		if (!puedeEditar && !esDestinatario) {
			throw new RecordatorioNoEncontradoError();
		}
		return { recordatorio, puedeEditar };
	}

	async exigirGestion(
		usuarioId: number,
		recordatorioId: number,
		incluyePapelera = false,
	): Promise<Recordatorio> {
		const recordatorio = incluyePapelera
			? await this.repo.buscarEliminadoPorId(recordatorioId)
			: await this.repo.buscarPorId(recordatorioId);
		if (!recordatorio) throw new RecordatorioNoEncontradoError();

		const orgId = recordatorio.getOrganizacionId();
		if (orgId === null) {
			if (recordatorio.getUsuarioId() !== usuarioId) {
				throw new RecordatorioNoEncontradoError();
			}
			return recordatorio;
		}

		await this.accesoOrg.exigir(usuarioId, orgId);
		const esCreador = recordatorio.getUsuarioId() === usuarioId;
		if (esCreador) return recordatorio;
		const esAdmin = await this.accesoOrg.esAdmin(usuarioId, orgId);
		if (!esAdmin) throw new RecordatorioPermisoError();
		return recordatorio;
	}

	async validarDestinatarios(
		usuarioId: number,
		organizacionId: number,
		paraTodos: boolean,
		destinatarioIds: number[],
	): Promise<void> {
		await this.accesoOrg.exigir(usuarioId, organizacionId);
		if (paraTodos) return;
		const unicos = [...new Set(destinatarioIds)];
		if (unicos.length === 0) {
			throw new RecordatorioInvalidoError(
				"Debes elegir al menos un destinatario o marcar toda la organización",
			);
		}
		const validos = await this.repo.sonMiembrosOrganizacion(
			organizacionId,
			unicos,
		);
		if (!validos) {
			throw new RecordatorioInvalidoError(
				"Todos los destinatarios deben ser miembros de la organización",
			);
		}
	}

	async esAdmin(usuarioId: number, organizacionId: number): Promise<boolean> {
		return this.accesoOrg.esAdmin(usuarioId, organizacionId);
	}
}
