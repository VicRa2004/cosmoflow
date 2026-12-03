import type { NotaRepository } from "../../domain/repository/NotaRepository";
import { enlazaA } from "../../domain/wikilinks";
import type { ProyectosNota } from "../services/ProyectosNota";

/** Backlinks: las notas del mismo ámbito (personales o del proyecto) que la enlazan con `[[…]]`. */
export class ObtenerEnlacesEntrantesUseCase {
	constructor(
		private readonly notaRepository: NotaRepository,
		private readonly proyectos: ProyectosNota,
	) {}

	async ejecutar(
		usuarioId: number,
		id: number,
	): Promise<{ id: number; titulo: string }[]> {
		const nota = await this.proyectos.buscarVisible(usuarioId, id);
		const { titulo } = nota.getDatos();
		const proyecto = nota.getProyecto();
		// Candidatas por texto (sirve el índice trigram) y luego el wikilink exacto.
		// shortcut: solo las 100 candidatas editadas más recientemente; paginar si una nota llega a tener más.
		const { datos } = await this.notaRepository.buscar(
			proyecto
				? { proyectoId: proyecto.proyectoId }
				: { usuarioId: nota.getUsuarioId() },
			{ pagina: 1, limite: 100, busqueda: `[${titulo}` },
		);
		return datos
			.filter(
				(n) => n.getId() !== id && enlazaA(n.getDatos().contenido, titulo),
			)
			.map((n) => ({ id: n.getId(), titulo: n.getDatos().titulo }));
	}
}
