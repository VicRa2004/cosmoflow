import type { Nota } from "../../domain/Nota";
import type { NotaVersionRepository } from "../../domain/repository/NotaVersionRepository";

export const TOPE_VERSIONES = 50;
/** El autoguardado escribe cada segundo: una versión por tramo de edición, no por guardado. */
const INTERVALO_MS = 10 * 60 * 1000;

/** Guarda en el historial el estado de una nota justo antes de cambiarla. */
export class HistorialNota {
	constructor(
		private readonly versiones: NotaVersionRepository,
		private readonly ahora: () => Date = () => new Date(),
	) {}

	/** Al cifrar: las versiones guardadas están en claro. */
	async borrar(notaId: number): Promise<void> {
		await this.versiones.eliminarTodas(notaId);
	}

	/**
	 * Si `cambios` toca el título o el contenido, guarda los actuales (salvo que ya haya una
	 * versión de los últimos 10 minutos; con `siempre`, sin esa espera, p. ej. al restaurar).
	 */
	async antesDeCambiar(
		nota: Nota,
		cambios: { titulo?: string; contenido?: string },
		siempre = false,
	): Promise<void> {
		const { titulo, contenido, sobre } = nota.getDatos();
		// Las cifradas no tienen historial (ADR 0008).
		if (sobre) return;
		const cambia =
			(cambios.titulo !== undefined && cambios.titulo !== titulo) ||
			(cambios.contenido !== undefined && cambios.contenido !== contenido);
		if (!cambia) return;
		const id = nota.getId();
		if (!siempre) {
			const ultima = await this.versiones.ultimaGuardada(id);
			if (ultima && this.ahora().getTime() - ultima.getTime() < INTERVALO_MS)
				return;
		}
		await this.versiones.guardar(
			id,
			{ titulo, contenido, editadaEn: nota.getUpdatedAt() ?? this.ahora() },
			TOPE_VERSIONES,
		);
	}
}
