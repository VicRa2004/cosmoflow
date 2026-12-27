import type { Paginacion } from "@/core/shared/domain/Paginacion";

export interface ComentarioTarea {
	id: number;
	tareaId: number;
	autorId: number;
	/** Para mostrarlo sin otra consulta: el autor puede no ser ya del contexto. */
	autorNombre: string;
	/** Clave del avatar del autor en el almacenamiento, si tiene. */
	autorAvatar: string | null;
	/** Comentario raíz al que responde (hilos de 1 nivel). */
	padreId: number | null;
	contenido: string;
	/** ID del token personal si se publicó por token/agente; `null` en sesión humana. */
	tokenPersonalId: number | null;
	/** Nombre del cliente o token personal; `null` en sesión humana. */
	clienteNombre: string | null;
	createdAt: Date;
	editadoEn: Date | null;
}

export interface ComentarioTareaRepository {
	/** Los más antiguos primero: se leen como una conversación. */
	listar: (
		tareaId: number,
		paginacion: { pagina: number; limite: number },
	) => Promise<Paginacion<ComentarioTarea>>;
	/** Solo si es de esa tarea. */
	buscarPorId: (tareaId: number, id: number) => Promise<ComentarioTarea | null>;
	crear: (datos: {
		tareaId: number;
		autorId: number;
		contenido: string;
		padreId?: number | null;
		tokenPersonalId?: number | null;
		clienteNombre?: string | null;
	}) => Promise<ComentarioTarea>;
	actualizar: (id: number, contenido: string) => Promise<ComentarioTarea>;
	eliminar: (id: number) => Promise<void>;
}
