import {
	fijadosMostrados,
	PREFERENCIAS_PREDETERMINADAS,
	type PreferenciasInterfaz,
} from "../../domain/PreferenciasInterfaz";
import type { PreferenciaRepository } from "../../domain/repository/PreferenciaRepository";

/** Las del usuario, con las predeterminadas en lo que no eligió. */
export class ObtenerPreferenciasInterfazUseCase {
	constructor(private readonly repo: PreferenciaRepository) {}

	async ejecutar(usuarioId: number): Promise<PreferenciasInterfaz> {
		const datos = {
			...PREFERENCIAS_PREDETERMINADAS,
			...(await this.repo.obtener(usuarioId)),
		};
		const ids = Object.values(datos.proyectosFijados).flat();
		if (ids.length === 0) return datos;
		const visibles = await this.repo.proyectosVisibles(usuarioId, ids);
		return {
			...datos,
			proyectosFijados: fijadosMostrados(datos.proyectosFijados, visibles),
		};
	}
}
