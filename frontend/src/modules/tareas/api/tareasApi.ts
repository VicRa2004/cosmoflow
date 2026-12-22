import { apiClient } from "@/core/api/client";
import type { components, paths } from "@/core/api/schema.gen";

export type TareaDto = components["schemas"]["TareaDto"];
export type CrearTareaInput =
	paths["/api/tareas"]["post"]["requestBody"]["content"]["application/json"];
export type ActualizarTareaInput =
	paths["/api/tareas/{id}"]["put"]["requestBody"]["content"]["application/json"];
type TareasPagina =
	paths["/api/tareas"]["get"]["responses"][200]["content"]["application/json"];

export type EstadisticasTareasDto =
	components["schemas"]["EstadisticasTareasDto"];
export type AccionLoteTareasInput =
	paths["/api/tareas/lote"]["post"]["requestBody"]["content"]["application/json"];
export type ResultadoLoteTareasDto =
	components["schemas"]["ResultadoLoteTareasDto"];
export type EstadoTarea = TareaDto["estado"];
export type PrioridadTarea = TareaDto["prioridad"];
export type RecurrenciaTarea = NonNullable<TareaDto["recurrencia"]>;
export type SubtareaDto = TareaDto["subtareas"][number];

export type TipoDestinoPendiente =
	"personal" | "organizacion" | "equipo" | "proyecto";

export interface ObtenerPendientesParams {
	pagina?: number;
	limite?: number;
	sinRevision?: boolean;
	todas?: boolean;
	venceDesde?: string;
	venceHasta?: string;
	sinFecha?: boolean;
	tipo?: TipoDestinoPendiente;
	organizacionId?: number;
	equipoId?: number;
	proyectoId?: number;
	prioridad?: PrioridadTarea;
	estado?: "pendiente" | "en_progreso";
	tagId?: number;
}

export type OrdenTareas =
	"vencimiento" | "vencimiento_desc" | "recientes" | "antiguas";

export interface ObtenerTareasParams {
	pagina?: number;
	limite?: number;
	busqueda?: string;
	estado?: EstadoTarea;
	fijada?: boolean;
	tagId?: number;
	/** Las que tienen a este usuario como responsable. */
	responsableId?: number;
	/** Sin destino, las personales; `organizacionId` solo, las de la organización. */
	organizacionId?: number;
	/** En las que se es responsable, de cualquier contexto (sin destino). */
	asignadas?: boolean;
	/** Las que se asignaron a otros, de cualquier contexto (sin destino). */
	asignadasPorMi?: boolean;
	/** Las «En revisión» que le toca revisar, de cualquier contexto (sin destino). */
	porRevisar?: boolean;
	equipoId?: number;
	proyectoId?: number;
	orden?: OrdenTareas;
}

/** RN-45: de personal a la organización, a un equipo o a un proyecto. */
export type DestinoTarea =
	{ organizacionId: number } | { equipoId: number } | { proyectoId: number };

/** Destino de una tarea compartida: equipo, proyecto o, si no, la organización sola. */
export const destinoDe = ({
	organizacionId,
	equipoId,
	proyectoId,
}: {
	organizacionId: number;
	equipoId?: number | null;
	proyectoId?: number | null;
}): DestinoTarea =>
	equipoId ? { equipoId } : proyectoId ? { proyectoId } : { organizacionId };

/** Solo las de equipo o proyecto pasan por «En revisión» (igual que el backend). */
export const tieneRevision = (t: {
	equipoId?: number | null;
	proyectoId?: number | null;
}) => !!(t.equipoId || t.proyectoId);

export const tareasApi = {
	async obtenerTodos(params: ObtenerTareasParams = {}): Promise<TareasPagina> {
		const response = await apiClient.get<TareasPagina>("/tareas", { params });
		return response.data;
	},

	async obtenerPendientes(
		params: ObtenerPendientesParams = {},
	): Promise<TareasPagina> {
		const response = await apiClient.get<TareasPagina>("/tareas/pendientes", {
			params,
		});
		return response.data;
	},

	/** Todo lo que el usuario ve con fecha entre `desde` y `hasta` (AAAA-MM-DD). */
	async calendario(desde: string, hasta: string): Promise<TareaDto[]> {
		const response = await apiClient.get<TareaDto[]>("/tareas/calendario", {
			params: { desde, hasta },
		});
		return response.data;
	},

	async estadisticas(destino: DestinoTarea): Promise<EstadisticasTareasDto> {
		const response = await apiClient.get<EstadisticasTareasDto>(
			"/tareas/estadisticas",
			{ params: destino },
		);
		return response.data;
	},

	async obtenerUno(id: number): Promise<TareaDto> {
		const response = await apiClient.get<TareaDto>(`/tareas/${id}`);
		return response.data;
	},

	async crear(datos: CrearTareaInput): Promise<TareaDto> {
		const response = await apiClient.post<TareaDto>("/tareas", datos);
		return response.data;
	},

	async actualizar(id: number, datos: ActualizarTareaInput): Promise<TareaDto> {
		const response = await apiClient.put<TareaDto>(`/tareas/${id}`, datos);
		return response.data;
	},

	async mover(id: number, destino: DestinoTarea): Promise<TareaDto> {
		const response = await apiClient.post<TareaDto>(
			`/tareas/${id}/mover`,
			destino,
		);
		return response.data;
	},

	async eliminar(id: number): Promise<void> {
		await apiClient.delete(`/tareas/${id}`);
	},

	async duplicar(id: number): Promise<TareaDto> {
		const response = await apiClient.post<TareaDto>(`/tareas/${id}/duplicar`);
		return response.data;
	},

	async accionLote(
		datos: AccionLoteTareasInput,
	): Promise<ResultadoLoteTareasDto> {
		const response = await apiClient.post<ResultadoLoteTareasDto>(
			"/tareas/lote",
			datos,
		);
		return response.data;
	},

	async eliminarLote(ids: number[]): Promise<ResultadoLoteTareasDto> {
		const response = await apiClient.post<ResultadoLoteTareasDto>(
			"/tareas/lote/eliminar",
			{ ids },
		);
		return response.data;
	},
};
