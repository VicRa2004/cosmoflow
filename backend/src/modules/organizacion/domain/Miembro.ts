/** `cliente` solo abre tickets de soporte: para todo lo demás es ajeno (ADR 0009). */
export type TipoMiembro = "interno" | "cliente";

/** Miembro de una organización tal como lo ven los demás (lectura, sin comportamiento). */
export interface Miembro {
	usuarioId: number;
	nombre: string;
	email: string;
	/** Clave del avatar del usuario. */
	avatar: string | null;
	isAdmin: boolean;
	/** Sus roles vivos en la organización (RN-14). */
	roles: { id: number; nombre: string }[];
	/** Desde cuándo es miembro. */
	createdAt: Date;
}
