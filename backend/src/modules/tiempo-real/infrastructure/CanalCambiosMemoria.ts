import type { Cambio, CanalCambios } from "../domain/Cambios";

type Escritor = (cambio: Cambio) => void;

/**
 * Conexiones SSE abiertas en este proceso, por usuario (varias pestañas o dispositivos).
 * shortcut: en memoria, vale con una réplica; con varias, un bus compartido (docs/escalado.md).
 */
export class CanalCambiosMemoria implements CanalCambios {
	private readonly conexiones = new Map<number, Set<Escritor>>();

	/** Devuelve la función que la da de baja. */
	conectar(usuarioId: number, escribir: Escritor): () => void {
		const delUsuario = this.conexiones.get(usuarioId) ?? new Set();
		delUsuario.add(escribir);
		this.conexiones.set(usuarioId, delUsuario);
		return () => {
			delUsuario.delete(escribir);
			// La baja puede repetirse cuando el usuario ya tiene un conjunto nuevo.
			if (
				delUsuario.size === 0 &&
				this.conexiones.get(usuarioId) === delUsuario
			) {
				this.conexiones.delete(usuarioId);
			}
		};
	}

	enviar(usuarioIds: number[], cambio: Cambio): void {
		for (const id of new Set(usuarioIds)) {
			for (const escribir of this.conexiones.get(id) ?? []) escribir(cambio);
		}
	}
}
