import { prisma } from "@/core/config/prisma";
import {
	type ArtefactoRelease,
	type EstadoRelease,
	PLATAFORMAS_ARTEFACTO,
	type PlataformaArtefacto,
	type Release,
} from "../../domain/Release";
import type {
	ActualizarReleaseDatos,
	CrearArtefactoDatos,
	CrearReleaseDatos,
	ReleaseRepository,
} from "../../domain/repository/ReleaseRepository";

const INCLUDE_RELEASE = {
	creadoPor: { select: { id: true, nombre: true } },
	artefactos: {
		orderBy: { createdAt: "desc" },
		include: { subidoPor: { select: { id: true, nombre: true } } },
	},
} as const;

const PLATAFORMAS_SET = new Set<string>(PLATAFORMAS_ARTEFACTO);

const normalizarPlataforma = (valor: string | null): PlataformaArtefacto =>
	valor && PLATAFORMAS_SET.has(valor) ? (valor as PlataformaArtefacto) : "otro";

function mapArtefacto(raw: {
	id: number;
	releaseId: number;
	subidoPorId: number | null;
	subidoPor: { id: number; nombre: string } | null;
	nombre: string;
	clave: string;
	tipo: string;
	plataforma: string | null;
	bytes: number;
	sha256: string;
	createdAt: Date;
}): ArtefactoRelease {
	return {
		id: raw.id,
		releaseId: raw.releaseId,
		subidoPorId: raw.subidoPorId,
		subidoPor: raw.subidoPor,
		nombre: raw.nombre,
		clave: raw.clave,
		tipo: raw.tipo,
		plataforma: normalizarPlataforma(raw.plataforma),
		bytes: raw.bytes,
		sha256: raw.sha256,
		createdAt: raw.createdAt,
	};
}

function mapRelease(raw: {
	id: number;
	organizacionId: number;
	proyectoId: number;
	creadoPorId: number | null;
	creadoPor: { id: number; nombre: string } | null;
	version: string;
	titulo: string;
	notas: string;
	estado: EstadoRelease;
	publicadoEn: Date | null;
	createdAt: Date;
	updatedAt: Date | null;
	artefactos: Parameters<typeof mapArtefacto>[0][];
}): Release {
	return {
		id: raw.id,
		organizacionId: raw.organizacionId,
		proyectoId: raw.proyectoId,
		creadoPorId: raw.creadoPorId,
		creadoPor: raw.creadoPor,
		version: raw.version,
		titulo: raw.titulo,
		notas: raw.notas,
		estado: raw.estado,
		publicadoEn: raw.publicadoEn,
		createdAt: raw.createdAt,
		updatedAt: raw.updatedAt,
		artefactos: raw.artefactos.map(mapArtefacto),
	};
}

export class PrismaReleaseRepository implements ReleaseRepository {
	async existeProyecto(
		organizacionId: number,
		proyectoId: number,
	): Promise<boolean> {
		const count = await prisma.proyecto.count({
			where: { id: proyectoId, organizacionId, deletedAt: null },
		});
		return count > 0;
	}

	async buscarPorProyecto(
		organizacionId: number,
		proyectoId: number,
		estado?: EstadoRelease,
	): Promise<Release[]> {
		const filas = await prisma.release.findMany({
			where: { organizacionId, proyectoId, ...(estado ? { estado } : {}) },
			include: INCLUDE_RELEASE,
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
		});
		return filas.map(mapRelease);
	}

	async buscarPorId(
		organizacionId: number,
		proyectoId: number,
		id: number,
	): Promise<Release | null> {
		const fila = await prisma.release.findFirst({
			where: { id, organizacionId, proyectoId },
			include: INCLUDE_RELEASE,
		});
		return fila ? mapRelease(fila) : null;
	}

	async buscarPorVersion(
		proyectoId: number,
		version: string,
	): Promise<Release | null> {
		const fila = await prisma.release.findUnique({
			where: { proyectoId_version: { proyectoId, version } },
			include: INCLUDE_RELEASE,
		});
		return fila ? mapRelease(fila) : null;
	}

	async crear(datos: CrearReleaseDatos): Promise<Release> {
		const fila = await prisma.release.create({
			data: datos,
			include: INCLUDE_RELEASE,
		});
		return mapRelease(fila);
	}

	async actualizar(
		id: number,
		datos: ActualizarReleaseDatos,
	): Promise<Release> {
		const fila = await prisma.release.update({
			where: { id },
			data: datos,
			include: INCLUDE_RELEASE,
		});
		return mapRelease(fila);
	}

	async eliminar(id: number): Promise<void> {
		await prisma.release.delete({ where: { id } });
	}

	async agregarArtefacto(
		datos: CrearArtefactoDatos,
	): Promise<ArtefactoRelease> {
		const fila = await prisma.artefactoRelease.create({
			data: datos,
			include: { subidoPor: { select: { id: true, nombre: true } } },
		});
		return mapArtefacto(fila);
	}

	async buscarArtefactoPorId(
		releaseId: number,
		artefactoId: number,
	): Promise<ArtefactoRelease | null> {
		const fila = await prisma.artefactoRelease.findFirst({
			where: { id: artefactoId, releaseId },
			include: { subidoPor: { select: { id: true, nombre: true } } },
		});
		return fila ? mapArtefacto(fila) : null;
	}

	async eliminarArtefacto(artefactoId: number): Promise<void> {
		await prisma.artefactoRelease.delete({ where: { id: artefactoId } });
	}
}
