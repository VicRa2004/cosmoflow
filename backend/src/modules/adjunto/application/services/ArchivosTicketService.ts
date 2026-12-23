import type { Almacenamiento } from "@/core/shared/domain/Almacenamiento";
import type {
	ArchivosTicket,
	ArchivoTicket,
} from "../../domain/ArchivosTicket";
import { AdjuntoNoEncontradoError } from "../../domain/error/AdjuntoNoEncontradoError";
import type {
	AdjuntoRepository,
	Archivo,
} from "../../domain/repository/AdjuntoRepository";
import { guardarArchivo } from "../useCases/ArchivosUseCases";

const aArchivoTicket = (a: Archivo): ArchivoTicket => ({
	id: a.id,
	nombre: a.nombre ?? `archivo-${a.id}`,
	tipo: a.tipo,
	bytes: a.bytes,
	mensajeId: a.ticketMensajeId ?? null,
	autor: a.autor,
	createdAt: a.createdAt,
});

export class ArchivosTicketService implements ArchivosTicket {
	constructor(
		private readonly repo: AdjuntoRepository,
		private readonly almacenamiento: Almacenamiento,
		private readonly maxBytes: number,
	) {}

	async subir(
		usuarioId: number,
		destino: { ticketId: number; ticketMensajeId?: number },
		archivo: { nombre: string; datos: Uint8Array },
	) {
		const id = await guardarArchivo(
			{
				repo: this.repo,
				almacenamiento: this.almacenamiento,
				maxBytes: this.maxBytes,
			},
			usuarioId,
			destino,
			archivo,
		);
		return aArchivoTicket((await this.repo.buscarArchivo(id)) as Archivo);
	}

	async listar(ticketId: number, soloPublicos: boolean) {
		const archivos = await this.repo.listarDeTicket(ticketId, soloPublicos);
		return archivos.map(aArchivoTicket);
	}

	async descargar(ticketId: number, id: number, soloPublicos: boolean) {
		const archivo = await this.buscar(ticketId, id, soloPublicos);
		const datos = await this.almacenamiento.obtener(archivo.clave);
		if (!datos) throw new AdjuntoNoEncontradoError();
		return {
			datos,
			tipo: archivo.tipo,
			nombre: aArchivoTicket(archivo).nombre,
		};
	}

	async eliminar(
		ticketId: number,
		id: number,
		soloPublicos: boolean,
		soloDe?: number,
	) {
		const archivo = await this.buscar(ticketId, id, soloPublicos);
		if (soloDe !== undefined && archivo.usuarioId !== soloDe) {
			throw new AdjuntoNoEncontradoError();
		}
		await this.almacenamiento.eliminar(archivo.clave);
		await this.repo.eliminar(archivo.id);
	}

	private async buscar(ticketId: number, id: number, soloPublicos: boolean) {
		const [archivo] = await this.repo.listarDeTicket(
			ticketId,
			soloPublicos,
			id,
		);
		if (!archivo) throw new AdjuntoNoEncontradoError();
		return archivo;
	}
}
