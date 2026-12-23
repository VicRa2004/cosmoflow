import { ClienteNoEncontradoError } from "../../domain/error/ClienteNoEncontradoError";
import { ProyectoNoEncontradoError } from "../../domain/error/ProyectoNoEncontradoError";
import type { OrganizacionRepository } from "../../domain/repository/OrganizacionRepository";
import type { ClienteDto } from "../dtos/ClienteDto";
import { buscarConPermiso } from "./buscarConPermiso";

/** Todo con `clientes:invitar`: ver, cambiar de proyectos y revocar clientes. */
export class ObtenerClientesUseCase {
	constructor(private readonly repo: OrganizacionRepository) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
	): Promise<ClienteDto[]> {
		await buscarConPermiso(
			this.repo,
			usuarioId,
			organizacionId,
			"clientes:invitar",
		);
		const clientes = await this.repo.buscarClientes(organizacionId);
		return clientes.map((c) => ({
			...c,
			createdAt: c.createdAt.toISOString(),
		}));
	}
}

export class CambiarProyectosClienteUseCase {
	constructor(private readonly repo: OrganizacionRepository) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		clienteId: number,
		proyectoIds: number[],
	): Promise<void> {
		await buscarConPermiso(
			this.repo,
			usuarioId,
			organizacionId,
			"clientes:invitar",
		);
		const ids = [...new Set(proyectoIds)];
		if (!(await this.repo.sonProyectos(organizacionId, ids))) {
			throw new ProyectoNoEncontradoError();
		}
		if (
			!(await this.repo.cambiarProyectosCliente(organizacionId, clienteId, ids))
		) {
			throw new ClienteNoEncontradoError();
		}
	}
}

export class RevocarClienteUseCase {
	constructor(private readonly repo: OrganizacionRepository) {}

	async ejecutar(
		usuarioId: number,
		organizacionId: number,
		clienteId: number,
	): Promise<void> {
		await buscarConPermiso(
			this.repo,
			usuarioId,
			organizacionId,
			"clientes:invitar",
		);
		if (!(await this.repo.revocarCliente(organizacionId, clienteId))) {
			throw new ClienteNoEncontradoError();
		}
	}
}
