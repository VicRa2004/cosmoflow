import { Entity } from "@/core/shared/domain/Entity";
import { EntityId } from "@/core/shared/domain/EntityId";
import { CifradoSoloPersonalError } from "./error/CifradoSoloPersonalError";
import { FaltaContenidoError } from "./error/FaltaContenidoError";
import { NotaCifradaError } from "./error/NotaCifradaError";
import type { SobreCifrado } from "./SobreCifrado";

export interface DatosNota {
	titulo: string;
	/** Markdown. */
	contenido: string;
	/** Nota cifrada (con `contenido` vacío), o `null` en una normal. */
	sobre: SobreCifrado | null;
	/** Color de acento (#rrggbb) o `null`. */
	color: string | null;
	/** Destacada al principio de los listados. */
	isFijada: boolean;
	/** Personal: tags del dueño; de proyecto: de la organización (RN-60). */
	tagIds: number[];
	/** Carpeta del mismo ámbito, o `null` en la raíz. */
	carpetaId: number | null;
}

export interface ProyectoNota {
	organizacionId: number;
	proyectoId: number;
}

/** Personal (RN-50: solo la ve su dueño) o de un proyecto (RN-33: sus miembros). */
export class Nota extends Entity {
	private readonly usuarioId: number;
	private datos: DatosNota;
	private readonly proyecto: ProyectoNota | null;
	/** Última edición; `null` en una nota sin guardar. */
	private readonly updatedAt: Date | null;
	private readonly createdAt: Date | null;
	private readonly version: number;

	private constructor(
		id: EntityId,
		usuarioId: number,
		datos: DatosNota,
		updatedAt: Date | null,
		proyecto: ProyectoNota | null,
		createdAt: Date | null,
		version = 1,
	) {
		super(id);
		this.usuarioId = usuarioId;
		this.proyecto = proyecto;
		this.datos = { ...datos, tagIds: [...new Set(datos.tagIds)] };
		this.updatedAt = updatedAt;
		this.createdAt = createdAt;
		this.version = version;
	}

	/** Sin `proyecto`, personal. */
	public static crear(
		usuarioId: number,
		datos: {
			titulo: string;
			contenido?: string;
			sobre?: SobreCifrado | null;
			color?: string | null;
			isFijada?: boolean;
			tagIds?: number[];
			carpetaId?: number | null;
		},
		proyecto: ProyectoNota | null = null,
	): Nota {
		if (datos.sobre) {
			if (datos.contenido) throw new NotaCifradaError();
			if (proyecto) throw new CifradoSoloPersonalError();
		}
		return new Nota(
			new EntityId(),
			usuarioId,
			{
				titulo: datos.titulo,
				contenido: datos.contenido ?? "",
				sobre: datos.sobre ?? null,
				color: datos.color ?? null,
				isFijada: datos.isFijada ?? false,
				tagIds: datos.tagIds ?? [],
				carpetaId: datos.carpetaId ?? null,
			},
			null,
			proyecto,
			null,
		);
	}

	public static reconstituir(
		id: number,
		usuarioId: number,
		datos: Omit<DatosNota, "isFijada" | "sobre"> & {
			isFijada?: boolean;
			sobre?: SobreCifrado | null;
		},
		updatedAt: Date,
		proyecto: ProyectoNota | null = null,
		createdAt: Date = updatedAt,
		version = 1,
	): Nota {
		return new Nota(
			new EntityId(id),
			usuarioId,
			{
				...datos,
				isFijada: datos.isFijada ?? false,
				sobre: datos.sobre ?? null,
			},
			updatedAt,
			proyecto,
			createdAt,
			version,
		);
	}

	/** Quien la creó; en las personales, su dueño. */
	getUsuarioId() {
		return this.usuarioId;
	}

	getProyecto(): ProyectoNota | null {
		return this.proyecto && { ...this.proyecto };
	}

	getDatos(): DatosNota {
		return { ...this.datos, tagIds: [...this.datos.tagIds] };
	}

	getUpdatedAt() {
		return this.updatedAt;
	}

	getCreatedAt() {
		return this.createdAt;
	}

	getVersion(): number {
		return this.version;
	}

	/**
	 * `undefined` deja el campo como está; `color: null` lo quita, `carpetaId: null` la saca a la raíz
	 * y `sobre: null` (con el contenido en claro) quita el cifrado.
	 */
	public actualizar(cambios: Partial<DatosNota>): void {
		const sobre =
			cambios.sobre === undefined ? this.datos.sobre : cambios.sobre;
		// Un cliente que no sabe de cifrado no puede pisar la nota.
		if (sobre && cambios.contenido) throw new NotaCifradaError();
		if (sobre && this.proyecto) throw new CifradoSoloPersonalError();
		if (!sobre && this.datos.sobre && cambios.contenido === undefined) {
			throw new FaltaContenidoError();
		}
		this.datos = {
			titulo: cambios.titulo ?? this.datos.titulo,
			contenido: sobre ? "" : (cambios.contenido ?? this.datos.contenido),
			sobre,
			color: cambios.color === undefined ? this.datos.color : cambios.color,
			isFijada: cambios.isFijada ?? this.datos.isFijada,
			tagIds: [...new Set(cambios.tagIds ?? this.datos.tagIds)],
			carpetaId:
				cambios.carpetaId === undefined
					? this.datos.carpetaId
					: cambios.carpetaId,
		};
	}
}
