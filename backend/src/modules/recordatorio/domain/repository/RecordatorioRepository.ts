import type { Paginacion } from "@/core/shared/domain/Paginacion";
import type { EstadoRecordatorio, Recordatorio } from "../Recordatorio";

export interface RecordatorioFiltros {
	pagina: number;
	limite: number;
	ambito?: "personal" | "organizacion";
	organizacionId?: number;
	estado?: EstadoRecordatorio;
}

export interface RecordatorioRepository {
	crear(recordatorio: Recordatorio): Promise<Recordatorio>;
	actualizar(recordatorio: Recordatorio): Promise<Recordatorio>;
	buscarPorId(id: number): Promise<Recordatorio | null>;
	buscarEliminadoPorId(id: number): Promise<Recordatorio | null>;
	listarVisibles(
		usuarioId: number,
		filtros: RecordatorioFiltros,
	): Promise<Paginacion<Recordatorio>>;
	listarPapelera(
		usuarioId: number,
		paginacion: { pagina: number; limite: number },
	): Promise<Paginacion<Recordatorio>>;
	eliminarLogico(id: number): Promise<void>;
	restaurar(id: number): Promise<void>;
	eliminarDefinitivo(id: number): Promise<void>;
	purgarEliminados(antesDe: Date): Promise<number>;
	listarPendientesParaDespachar(
		ahora: Date,
		limite: number,
	): Promise<Recordatorio[]>;
	obtenerMiembrosOrganizacion(organizacionId: number): Promise<number[]>;
	sonMiembrosOrganizacion(
		organizacionId: number,
		usuarioIds: number[],
	): Promise<boolean>;
}
