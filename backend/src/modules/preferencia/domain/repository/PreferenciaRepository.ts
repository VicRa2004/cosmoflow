import type { PreferenciasInterfaz } from "../PreferenciasInterfaz";

/** Una fila por usuario; sin fila, las predeterminadas. */
export interface PreferenciaRepository {
	/** Lo guardado tal cual (puede faltar alguna opción nueva); `{}` si nunca guardó. */
	obtener: (usuarioId: number) => Promise<Partial<PreferenciasInterfaz>>;
	/** De esos ids, los proyectos que el usuario ve ahora: id → organización. */
	proyectosVisibles: (
		usuarioId: number,
		ids: number[],
	) => Promise<Map<number, number>>;
	guardar: (usuarioId: number, datos: PreferenciasInterfaz) => Promise<void>;
}
