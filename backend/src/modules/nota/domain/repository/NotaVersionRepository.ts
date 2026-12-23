/** Título y contenido que tuvo una nota, y cuándo se guardaron en ella. */
export interface VersionNota {
	id: number;
	titulo: string;
	contenido: string;
	editadaEn: Date;
}

export type VersionNotaIndice = Omit<VersionNota, "contenido">;

export interface NotaVersionRepository {
	/** Sin contenido; la más reciente primero. */
	listar: (notaId: number) => Promise<VersionNotaIndice[]>;
	buscar: (notaId: number, id: number) => Promise<VersionNota | null>;
	/** Cuándo se guardó la última versión, o `null` si no tiene. */
	ultimaGuardada: (notaId: number) => Promise<Date | null>;
	/** La guarda y borra las más antiguas que pasen de `tope`. */
	guardar: (
		notaId: number,
		version: Omit<VersionNota, "id">,
		tope: number,
	) => Promise<void>;
	/** Borra todo el texto en claro anterior que el servidor guarde de esa nota. */
	eliminarTodas: (notaId: number) => Promise<void>;
}
