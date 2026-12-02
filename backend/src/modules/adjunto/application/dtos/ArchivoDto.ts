export interface ArchivoDto {
	id: number;
	nombre: string;
	tipo: string;
	bytes: number;
	/** Ruta de descarga: `/api/tareas/{id}/archivos/{archivoId}` o la de la nota. */
	url: string;
	autor: { id: number; nombre: string };
	createdAt: string;
}
