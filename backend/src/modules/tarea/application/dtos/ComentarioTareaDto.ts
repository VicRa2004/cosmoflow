export interface ComentarioTareaDto {
	id: number;
	tareaId: number;
	autorId: number;
	autorNombre: string;
	autorAvatarUrl: string | null;
	padreId: number | null;
	contenido: string;
	tokenPersonalId: number | null;
	clienteNombre: string | null;
	createdAt: string;
	editadoEn: string | null;
}
