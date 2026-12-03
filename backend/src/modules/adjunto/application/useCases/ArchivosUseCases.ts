import { randomUUID } from "node:crypto";
import type { Almacenamiento } from "@/core/shared/domain/Almacenamiento";
import type { DestinoArchivo } from "../../domain/DestinoArchivo";
import { AdjuntoInvalidoError } from "../../domain/error/AdjuntoInvalidoError";
import { AdjuntoNoEncontradoError } from "../../domain/error/AdjuntoNoEncontradoError";
import { ArchivoDemasiadoGrandeError } from "../../domain/error/ArchivoDemasiadoGrandeError";
import type {
	AdjuntoRepository,
	Archivo,
} from "../../domain/repository/AdjuntoRepository";
import {
	detectarTipoArchivo,
	EXTENSIONES_ARCHIVO,
} from "../../domain/tipoArchivo";
import type { ArchivoDto } from "../dtos/ArchivoDto";
import type { AccesoDestino } from "../services/AccesoDestino";

const aDto = (archivo: Archivo): ArchivoDto => ({
	id: archivo.id,
	nombre: archivo.nombre ?? `archivo-${archivo.id}`,
	tipo: archivo.tipo,
	bytes: archivo.bytes,
	url: archivo.tareaId
		? `/api/tareas/${archivo.tareaId}/archivos/${archivo.id}`
		: `/api/notas/${archivo.notaId}/archivos/${archivo.id}`,
	autor: archivo.autor,
	createdAt: archivo.createdAt.toISOString(),
});

/** Sin rutas ni caracteres de control; los nombres larguísimos conservan el final (la extensión). */
const limpiarNombre = (nombre: string) =>
	(nombre.split(/[\\/]/).pop() ?? "")
		// biome-ignore lint/suspicious/noControlCharactersInRegex: se quitan a propósito
		.replace(/[\u0000-\u001f\u007f]/g, "")
		.trim()
		.slice(-255) || "archivo";

/** Archivo de la tarea o nota, o 404 si es de otra. */
async function buscarEn(
	repo: AdjuntoRepository,
	destino: DestinoArchivo,
	id: number,
): Promise<Archivo> {
	const archivo = await repo.buscarArchivo(id);
	const coincide =
		archivo &&
		("tareaId" in destino
			? archivo.tareaId === destino.tareaId
			: archivo.notaId === destino.notaId);
	if (!coincide) throw new AdjuntoNoEncontradoError();
	return archivo;
}

/**
 * Adjunta un documento a una tarea o nota (#270). Solo los tipos de la lista blanca,
 * comprobados por sus bytes. Al purgar la tarea o nota queda huérfano y lo borra
 * `LimpiarAdjuntosHuerfanosUseCase`.
 */
export class SubirArchivoUseCase {
	constructor(
		private readonly repo: AdjuntoRepository,
		private readonly almacenamiento: Almacenamiento,
		private readonly acceso: AccesoDestino,
		private readonly maxBytes: number,
	) {}

	async ejecutar(
		usuarioId: number,
		destino: DestinoArchivo,
		archivo: { nombre: string; datos: Uint8Array },
	): Promise<ArchivoDto> {
		await this.acceso.exigir(usuarioId, destino);
		const { datos } = archivo;
		if (datos.byteLength > this.maxBytes) {
			throw new ArchivoDemasiadoGrandeError(this.maxBytes);
		}
		const nombre = limpiarNombre(archivo.nombre);
		const formato = detectarTipoArchivo(nombre, datos);
		if (!formato) {
			throw new AdjuntoInvalidoError(
				`«${nombre}» no está permitido o su contenido no coincide con la extensión. Se admiten: ${EXTENSIONES_ARCHIVO.join(", ")}`,
			);
		}

		const clave = `adjuntos/${usuarioId}/${randomUUID()}.${formato.ext}`;
		await this.almacenamiento.guardar(clave, datos, formato.tipo);
		try {
			const { id } = await this.repo.crear({
				usuarioId,
				clave,
				tipo: formato.tipo,
				bytes: datos.byteLength,
				organizacionId: null,
				equipoId: null,
				proyectoId: null,
				tareaId: "tareaId" in destino ? destino.tareaId : null,
				notaId: "notaId" in destino ? destino.notaId : null,
				nombre,
			});
			return aDto((await this.repo.buscarArchivo(id)) as Archivo);
		} catch (error) {
			await this.almacenamiento.eliminar(clave);
			throw error;
		}
	}
}

export class ObtenerArchivosUseCase {
	constructor(
		private readonly repo: AdjuntoRepository,
		private readonly acceso: AccesoDestino,
	) {}

	async ejecutar(
		usuarioId: number,
		destino: DestinoArchivo,
	): Promise<ArchivoDto[]> {
		await this.acceso.exigir(usuarioId, destino);
		return (await this.repo.listarArchivos(destino)).map(aDto);
	}
}

export class DescargarArchivoUseCase {
	constructor(
		private readonly repo: AdjuntoRepository,
		private readonly almacenamiento: Almacenamiento,
		private readonly acceso: AccesoDestino,
	) {}

	async ejecutar(
		usuarioId: number,
		destino: DestinoArchivo,
		id: number,
	): Promise<{ datos: Uint8Array<ArrayBuffer>; tipo: string; nombre: string }> {
		await this.acceso.exigir(usuarioId, destino);
		const archivo = await buscarEn(this.repo, destino, id);
		const datos = await this.almacenamiento.obtener(archivo.clave);
		if (!datos) throw new AdjuntoNoEncontradoError();
		return { datos, tipo: archivo.tipo, nombre: aDto(archivo).nombre };
	}
}

/** Lo puede quitar cualquiera que vea la tarea o nota, como su contenido. */
export class EliminarArchivoUseCase {
	constructor(
		private readonly repo: AdjuntoRepository,
		private readonly almacenamiento: Almacenamiento,
		private readonly acceso: AccesoDestino,
	) {}

	async ejecutar(
		usuarioId: number,
		destino: DestinoArchivo,
		id: number,
	): Promise<void> {
		await this.acceso.exigir(usuarioId, destino);
		const archivo = await buscarEn(this.repo, destino, id);
		// Primero el archivo, como la limpieza: si falla, la fila queda y se reintenta.
		await this.almacenamiento.eliminar(archivo.clave);
		await this.repo.eliminar(archivo.id);
	}
}
