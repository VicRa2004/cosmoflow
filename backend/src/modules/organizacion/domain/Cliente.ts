/** Quien solo abre tickets de soporte en algunos proyectos (ADR 0009). */
export interface Cliente {
	usuarioId: number;
	nombre: string;
	email: string;
	createdAt: Date;
	proyectos: { id: number; nombre: string }[];
}
