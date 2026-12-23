export interface ClienteDto {
	usuarioId: number;
	nombre: string;
	email: string;
	/** ISO 8601 */
	createdAt: string;
	proyectos: { id: number; nombre: string }[];
}
