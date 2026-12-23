import {
	combinarFijados,
	PREFERENCIAS_PREDETERMINADAS,
	type PreferenciasInterfaz,
} from "../../domain/PreferenciasInterfaz";
import type { PreferenciaRepository } from "../../domain/repository/PreferenciaRepository";
import type { ObtenerPreferenciasInterfazUseCase } from "./ObtenerPreferenciasInterfazUseCase";

/** Cambia solo las enviadas; devuelve todas. */
export class ActualizarPreferenciasInterfazUseCase {
	constructor(
		private readonly repo: PreferenciaRepository,
		private readonly obtener: ObtenerPreferenciasInterfazUseCase,
	) {}

	async ejecutar(
		usuarioId: number,
		cambios: Partial<PreferenciasInterfaz>,
	): Promise<PreferenciasInterfaz> {
		// Lo guardado, no lo mostrado: `obtener` oculta fijados que hay que conservar.
		const guardadas = {
			...PREFERENCIAS_PREDETERMINADAS,
			...(await this.repo.obtener(usuarioId)),
		};
		const datos = { ...guardadas, ...cambios };
		const enviados = cambios.proyectosFijados;
		if (enviados) {
			const visibles = await this.repo.proyectosVisibles(usuarioId, [
				...Object.values(guardadas.proyectosFijados).flat(),
				...Object.values(enviados).flat(),
			]);
			datos.proyectosFijados = combinarFijados(
				guardadas.proyectosFijados,
				enviados,
				visibles,
			);
		}
		await this.repo.guardar(usuarioId, datos);
		return this.obtener.ejecutar(usuarioId);
	}
}
