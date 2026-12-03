/** Tarea o nota a la que se adjunta un archivo. */
export type DestinoArchivo = { tareaId: number } | { notaId: number };

/**
 * Lo implementan `tarea` y `nota` (se registra con `ADJUNTO_TOKENS`): ¿ve `usuarioId`
 * esa tarea o nota? Quien la ve, ve, sube y quita sus archivos.
 */
export interface VisibilidadDestino {
	ve: (usuarioId: number, id: number) => Promise<boolean>;
}
