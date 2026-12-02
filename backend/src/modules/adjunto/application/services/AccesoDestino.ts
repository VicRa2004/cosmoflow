import type {
	DestinoArchivo,
	VisibilidadDestino,
} from "../../domain/DestinoArchivo";
import { DestinoNoEncontradoError } from "../../domain/error/DestinoNoEncontradoError";

/** Quien ve la tarea o nota ve, sube y quita sus archivos; para el resto no existe. */
export class AccesoDestino {
	constructor(
		private readonly tareas: VisibilidadDestino,
		private readonly notas: VisibilidadDestino,
	) {}

	async exigir(usuarioId: number, destino: DestinoArchivo): Promise<void> {
		const ve =
			"tareaId" in destino
				? await this.tareas.ve(usuarioId, destino.tareaId)
				: await this.notas.ve(usuarioId, destino.notaId);
		if (!ve) throw new DestinoNoEncontradoError();
	}
}
