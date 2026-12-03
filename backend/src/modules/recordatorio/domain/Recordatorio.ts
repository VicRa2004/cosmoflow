import { Entity } from "@/core/shared/domain/Entity";
import { EntityId } from "@/core/shared/domain/EntityId";
import {
	calcularPrimeraOcurrencia,
	calcularSiguienteOcurrencia,
	esZonaHorariaValida,
	type ReglaRepeticion,
	type TipoRepeticion,
} from "./calcularOcurrencia";
import { RecordatorioInvalidoError } from "./error/RecordatorioInvalidoError";

export const ESTADOS_RECORDATORIO = ["activo", "pausado", "terminado"] as const;
export type EstadoRecordatorio = (typeof ESTADOS_RECORDATORIO)[number];

export interface PersonaRecordatorio {
	id: number;
	nombre: string;
}

export interface DatosRecordatorio {
	titulo: string;
	descripcion: string;
	organizacionId: number | null;
	paraTodos: boolean;
	destinatarioIds: number[];
	zonaHoraria: string;
	fechaInicio: string;
	horaLocal: string;
	tipoRepeticion: TipoRepeticion;
	intervalo: number;
	diasSemana: number[];
	fechaFin: string | null;
	maxRepeticiones: number | null;
}

export interface EstadoEjecucionRecordatorio {
	estado: EstadoRecordatorio;
	proximaOcurrencia: Date | null;
	ultimoEnvioEn: Date | null;
	ocurrenciasEnviadas: number;
}

export interface MetadatosRecordatorio {
	creadorNombre?: string;
	organizacionNombre?: string | null;
	destinatarios?: PersonaRecordatorio[];
	createdAt?: Date;
	updatedAt?: Date | null;
	deletedAt?: Date | null;
}

const HORA_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const FECHA_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Recordatorio independiente de tareas, personal o de organización.
 */
export class Recordatorio extends Entity {
	private readonly usuarioId: number;
	private datos: DatosRecordatorio;
	private ejecucion: EstadoEjecucionRecordatorio;
	private readonly metadatos: MetadatosRecordatorio;

	private constructor(
		id: EntityId,
		usuarioId: number,
		datos: DatosRecordatorio,
		ejecucion: EstadoEjecucionRecordatorio,
		metadatos: MetadatosRecordatorio = {},
	) {
		super(id);
		this.usuarioId = usuarioId;
		this.datos = Recordatorio.validar(datos);
		this.ejecucion = ejecucion;
		this.metadatos = metadatos;
	}

	public static crear(
		usuarioId: number,
		entrada: {
			titulo: string;
			descripcion?: string;
			organizacionId?: number | null;
			paraTodos?: boolean;
			destinatarioIds?: number[];
			zonaHoraria: string;
			fechaInicio: string;
			horaLocal: string;
			tipoRepeticion?: TipoRepeticion;
			intervalo?: number;
			diasSemana?: number[];
			fechaFin?: string | null;
			maxRepeticiones?: number | null;
		},
		ahora: Date = new Date(),
	): Recordatorio {
		const organizacionId = entrada.organizacionId ?? null;
		const datos = Recordatorio.validar({
			titulo: entrada.titulo.trim(),
			descripcion: (entrada.descripcion ?? "").trim(),
			organizacionId,
			paraTodos: organizacionId === null ? false : (entrada.paraTodos ?? false),
			destinatarioIds:
				organizacionId === null || entrada.paraTodos
					? []
					: [...new Set(entrada.destinatarioIds ?? [])],
			zonaHoraria: entrada.zonaHoraria,
			fechaInicio: entrada.fechaInicio,
			horaLocal: entrada.horaLocal,
			tipoRepeticion: entrada.tipoRepeticion ?? "una_vez",
			intervalo: entrada.intervalo ?? 1,
			diasSemana: [...new Set(entrada.diasSemana ?? [])].sort((a, b) => a - b),
			fechaFin: entrada.fechaFin ?? null,
			maxRepeticiones: entrada.maxRepeticiones ?? null,
		});

		const proxima = calcularPrimeraOcurrencia(datos, ahora);
		if (proxima === null || proxima.getTime() <= ahora.getTime()) {
			throw new RecordatorioInvalidoError(
				"La fecha y hora del recordatorio deben ser futuras",
			);
		}

		return new Recordatorio(new EntityId(), usuarioId, datos, {
			estado: "activo",
			proximaOcurrencia: proxima,
			ultimoEnvioEn: null,
			ocurrenciasEnviadas: 0,
		});
	}

	public static reconstituir(
		id: number,
		usuarioId: number,
		datos: DatosRecordatorio,
		ejecucion: EstadoEjecucionRecordatorio,
		metadatos: MetadatosRecordatorio = {},
	): Recordatorio {
		return new Recordatorio(
			new EntityId(id),
			usuarioId,
			datos,
			ejecucion,
			metadatos,
		);
	}

	getUsuarioId(): number {
		return this.usuarioId;
	}

	getOrganizacionId(): number | null {
		return this.datos.organizacionId;
	}

	esPersonal(): boolean {
		return this.datos.organizacionId === null;
	}

	getDatos(): DatosRecordatorio {
		return {
			...this.datos,
			destinatarioIds: [...this.datos.destinatarioIds],
			diasSemana: [...this.datos.diasSemana],
		};
	}

	getRegla(): ReglaRepeticion {
		return {
			zonaHoraria: this.datos.zonaHoraria,
			fechaInicio: this.datos.fechaInicio,
			horaLocal: this.datos.horaLocal,
			tipoRepeticion: this.datos.tipoRepeticion,
			intervalo: this.datos.intervalo,
			diasSemana: [...this.datos.diasSemana],
			fechaFin: this.datos.fechaFin,
			maxRepeticiones: this.datos.maxRepeticiones,
		};
	}

	getEjecucion(): EstadoEjecucionRecordatorio {
		return { ...this.ejecucion };
	}

	getMetadatos(): MetadatosRecordatorio {
		return {
			...this.metadatos,
			destinatarios: this.metadatos.destinatarios?.map((d) => ({ ...d })),
		};
	}

	public actualizar(
		cambios: Partial<Omit<DatosRecordatorio, "organizacionId">>,
		ahora: Date = new Date(),
	): void {
		const previo = this.datos;
		const paraTodos =
			this.datos.organizacionId === null
				? false
				: (cambios.paraTodos ?? this.datos.paraTodos);
		const destinatarioIds =
			this.datos.organizacionId === null || paraTodos
				? []
				: [...new Set(cambios.destinatarioIds ?? this.datos.destinatarioIds)];

		const nuevo = Recordatorio.validar({
			titulo:
				cambios.titulo !== undefined
					? cambios.titulo.trim()
					: this.datos.titulo,
			descripcion:
				cambios.descripcion !== undefined
					? cambios.descripcion.trim()
					: this.datos.descripcion,
			organizacionId: this.datos.organizacionId,
			paraTodos,
			destinatarioIds,
			zonaHoraria: cambios.zonaHoraria ?? this.datos.zonaHoraria,
			fechaInicio: cambios.fechaInicio ?? this.datos.fechaInicio,
			horaLocal: cambios.horaLocal ?? this.datos.horaLocal,
			tipoRepeticion: cambios.tipoRepeticion ?? this.datos.tipoRepeticion,
			intervalo: cambios.intervalo ?? this.datos.intervalo,
			diasSemana: [
				...new Set(cambios.diasSemana ?? this.datos.diasSemana),
			].sort((a, b) => a - b),
			fechaFin:
				cambios.fechaFin === undefined ? this.datos.fechaFin : cambios.fechaFin,
			maxRepeticiones:
				cambios.maxRepeticiones === undefined
					? this.datos.maxRepeticiones
					: cambios.maxRepeticiones,
		});

		const cambioProgramacion =
			nuevo.zonaHoraria !== previo.zonaHoraria ||
			nuevo.fechaInicio !== previo.fechaInicio ||
			nuevo.horaLocal !== previo.horaLocal ||
			nuevo.tipoRepeticion !== previo.tipoRepeticion ||
			nuevo.intervalo !== previo.intervalo ||
			nuevo.fechaFin !== previo.fechaFin ||
			nuevo.maxRepeticiones !== previo.maxRepeticiones ||
			nuevo.diasSemana.join(",") !== previo.diasSemana.join(",");

		this.datos = nuevo;

		if (cambioProgramacion && this.ejecucion.estado !== "pausado") {
			const proxima =
				this.ejecucion.ocurrenciasEnviadas > 0 &&
				nuevo.tipoRepeticion !== "una_vez"
					? calcularSiguienteOcurrencia(
							nuevo,
							this.ejecucion.ultimoEnvioEn ?? ahora,
							this.ejecucion.ocurrenciasEnviadas,
							ahora,
						)
					: calcularPrimeraOcurrencia(nuevo, ahora);

			if (proxima === null || proxima.getTime() <= ahora.getTime()) {
				throw new RecordatorioInvalidoError(
					"La nueva programación no tiene ocurrencias futuras válidas",
				);
			}
			this.ejecucion = {
				...this.ejecucion,
				estado: "activo",
				proximaOcurrencia: proxima,
			};
		}
	}

	public pausar(): void {
		if (this.ejecucion.estado === "terminado") {
			throw new RecordatorioInvalidoError(
				"Un recordatorio terminado no se puede pausar",
			);
		}
		this.ejecucion = {
			...this.ejecucion,
			estado: "pausado",
			proximaOcurrencia: null,
		};
	}

	public activar(ahora: Date = new Date()): void {
		if (this.ejecucion.estado === "activo") return;
		const proxima =
			this.ejecucion.ocurrenciasEnviadas === 0
				? calcularPrimeraOcurrencia(this.datos, ahora)
				: calcularSiguienteOcurrencia(
						this.datos,
						this.ejecucion.ultimoEnvioEn ?? ahora,
						this.ejecucion.ocurrenciasEnviadas,
						ahora,
					);

		if (proxima === null || proxima.getTime() <= ahora.getTime()) {
			throw new RecordatorioInvalidoError(
				"No quedan ocurrencias futuras; actualiza la fecha o las reglas de repetición antes de activarlo",
			);
		}

		this.ejecucion = {
			...this.ejecucion,
			estado: "activo",
			proximaOcurrencia: proxima,
		};
	}

	public registrarEnvio(ahora: Date): void {
		const enviadas = this.ejecucion.ocurrenciasEnviadas + 1;
		const referencia = this.ejecucion.proximaOcurrencia ?? ahora;
		const siguiente = calcularSiguienteOcurrencia(
			this.datos,
			referencia,
			enviadas,
			ahora,
		);
		this.ejecucion = {
			estado: siguiente === null ? "terminado" : "activo",
			proximaOcurrencia: siguiente,
			ultimoEnvioEn: ahora,
			ocurrenciasEnviadas: enviadas,
		};
	}

	/** Al sacar de la papelera, evita disparar ocurrencias atrasadas o vencidas. */
	public sincronizarAlRestaurar(ahora: Date = new Date()): boolean {
		if (
			this.ejecucion.estado !== "activo" ||
			this.ejecucion.proximaOcurrencia === null ||
			this.ejecucion.proximaOcurrencia.getTime() > ahora.getTime()
		) {
			return false;
		}
		const siguiente = calcularSiguienteOcurrencia(
			this.datos,
			this.ejecucion.proximaOcurrencia,
			this.ejecucion.ocurrenciasEnviadas,
			ahora,
		);
		this.ejecucion = {
			...this.ejecucion,
			estado: siguiente === null ? "terminado" : "activo",
			proximaOcurrencia: siguiente,
		};
		return true;
	}

	private static validar(datos: DatosRecordatorio): DatosRecordatorio {
		if (!datos.titulo || datos.titulo.length > 255) {
			throw new RecordatorioInvalidoError(
				"El título debe tener entre 1 y 255 caracteres",
			);
		}
		if (!esZonaHorariaValida(datos.zonaHoraria)) {
			throw new RecordatorioInvalidoError(
				`Zona horaria no válida: ${datos.zonaHoraria}`,
			);
		}
		if (!FECHA_REGEX.test(datos.fechaInicio)) {
			throw new RecordatorioInvalidoError("La fecha de inicio no es válida");
		}
		if (!HORA_REGEX.test(datos.horaLocal)) {
			throw new RecordatorioInvalidoError("La hora local debe ser HH:mm");
		}
		if (datos.intervalo < 1 || !Number.isInteger(datos.intervalo)) {
			throw new RecordatorioInvalidoError(
				"El intervalo de repetición debe ser un entero mayor o igual a 1",
			);
		}
		if (datos.tipoRepeticion === "semanal") {
			if (
				datos.diasSemana.length === 0 ||
				datos.diasSemana.some((d) => !Number.isInteger(d) || d < 1 || d > 7)
			) {
				throw new RecordatorioInvalidoError(
					"La repetición semanal requiere al menos un día válido (1 a 7)",
				);
			}
		}
		if (datos.fechaFin !== null) {
			if (!FECHA_REGEX.test(datos.fechaFin)) {
				throw new RecordatorioInvalidoError("La fecha de fin no es válida");
			}
			if (datos.fechaFin < datos.fechaInicio) {
				throw new RecordatorioInvalidoError(
					"La fecha de fin no puede ser anterior a la fecha de inicio",
				);
			}
		}
		if (
			datos.maxRepeticiones !== null &&
			(!Number.isInteger(datos.maxRepeticiones) || datos.maxRepeticiones < 1)
		) {
			throw new RecordatorioInvalidoError(
				"El máximo de repeticiones debe ser al menos 1",
			);
		}
		if (
			datos.organizacionId !== null &&
			!datos.paraTodos &&
			datos.destinatarioIds.length === 0
		) {
			throw new RecordatorioInvalidoError(
				"Debes elegir al menos un destinatario o marcar toda la organización",
			);
		}
		return datos;
	}
}
