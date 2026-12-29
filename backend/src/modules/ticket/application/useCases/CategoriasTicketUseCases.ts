import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import { TicketConflictoError } from "../../domain/error/TicketConflictoError";
import { TicketNoEncontradoError } from "../../domain/error/TicketNoEncontradoError";
import type {
	Referencia,
	TicketRepository,
} from "../../domain/repository/TicketRepository";
import type { AccesoTickets } from "../services/AccesoTickets";

/** Solo `tickets:configurar`. El borrado es lógico: los tickets la siguen mostrando. */
export class CategoriasTicketUseCases {
	constructor(
		private readonly acceso: AccesoTickets,
		private readonly repo: TicketRepository,
		private readonly uow: UnitOfWork,
	) {}

	async listar(
		usuarioId: number,
		organizacionId: number,
	): Promise<Referencia[]> {
		await this.acceso.configurador(usuarioId, organizacionId);
		return this.repo.categorias(organizacionId);
	}

	async crear(
		usuarioId: number,
		organizacionId: number,
		nombre: string,
	): Promise<Referencia> {
		await this.acceso.configurador(usuarioId, organizacionId);
		return this.uow.ejecutar(async () => {
			await this.exigirLibre(organizacionId, nombre);
			return this.repo.crearCategoria(organizacionId, nombre);
		});
	}

	async renombrar(
		usuarioId: number,
		organizacionId: number,
		id: number,
		nombre: string,
	): Promise<Referencia> {
		await this.acceso.configurador(usuarioId, organizacionId);
		return this.uow.ejecutar(async () => {
			await this.exigirLibre(organizacionId, nombre, id);
			await this.exigirActiva(organizacionId, id);
			await this.repo.renombrarCategoria(id, nombre);
			return { id, nombre };
		});
	}

	async eliminar(
		usuarioId: number,
		organizacionId: number,
		id: number,
	): Promise<void> {
		await this.acceso.configurador(usuarioId, organizacionId);
		await this.uow.ejecutar(async () => {
			await this.exigirActiva(organizacionId, id);
			await this.repo.borrarCategoria(id);
		});
	}

	private async exigirActiva(organizacionId: number, id: number) {
		if (!(await this.repo.existeCategoria(organizacionId, id))) {
			throw new TicketNoEncontradoError("Categoría no encontrada");
		}
	}

	/** Sin distinguir mayúsculas; `propia` es la que se está renombrando. */
	private async exigirLibre(
		organizacionId: number,
		nombre: string,
		propia?: number,
	) {
		await this.repo.bloquearCategorias(organizacionId);
		const buscado = nombre.toLowerCase();
		const activas = await this.repo.categorias(organizacionId);
		if (
			activas.some((c) => c.id !== propia && c.nombre.toLowerCase() === buscado)
		) {
			throw new TicketConflictoError("Ya hay una categoría con ese nombre");
		}
	}
}
