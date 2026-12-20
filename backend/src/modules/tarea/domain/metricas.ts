import type { EstadoTarea } from "./Tarea";

/** Lo justo de una tarea para calcular métricas. */
export interface TareaMetrica {
	organizacionId: number | null;
	proyectoId: number | null;
	estado: EstadoTarea;
	/** Día `YYYY-MM-DD` o `null`. */
	fechaVencimiento: string | null;
	ultimaActividad: Date;
	iniciadaEn: Date | null;
	revisionEn: Date | null;
	completadaEn: Date | null;
	responsableIds: number[];
	/** Tiene dependencias sin resolver. */
	bloqueada: boolean;
}

export interface FiltroMetricas {
	/** Sin ella, «Mis métricas»: las personales y en las que se es responsable. */
	organizacionId?: number;
	equipoId?: number;
	proyectoId?: number;
	responsableId?: number;
	/** Días `YYYY-MM-DD`, ambos incluidos: periodo de las completadas. */
	desde: string;
	hasta: string;
}

interface Tiempos {
	/** Horas promedio de iniciada a completada; `null` sin datos. */
	cicloHoras: number | null;
}

export interface MetricasTareas {
	entregas: {
		/** Lunes (UTC) de cada semana con completadas. */
		porSemana: { semana: string; completadas: number }[];
		porProyecto: ({
			proyectoId: number | null;
			completadas: number;
		} & Tiempos)[];
		porOrganizacion: { organizacionId: number | null; completadas: number }[];
	};
	/** Por responsable: completadas en el periodo y carga abierta. */
	personas: ({
		usuarioId: number;
		completadas: number;
		abiertas: number;
	} & Tiempos)[];
	tiempos: Tiempos & {
		/** Horas promedio de la última entrada en revisión a completada. */
		revisionHoras: number | null;
		/** Fracción (0–1) de las completadas con vencimiento que se entregaron a tiempo. */
		aTiempo: number | null;
		conVencimiento: number;
	};
	salud: {
		abiertas: number;
		vencidas: number;
		bloqueadas: number;
		sinResponsable: number;
		/** Abiertas sin cambios en `DIAS_ESTANCADA` días. */
		estancadas: number;
	};
	/** Completadas por día (heatmap). */
	actividad: { dia: string; completadas: number }[];
}

export const DIAS_ESTANCADA = 14;
const HORA = 3_600_000;
const DIA = 24 * HORA;

const abierta = (estado: EstadoTarea) =>
	estado === "pendiente" ||
	estado === "en_progreso" ||
	estado === "en_revision";
// shortcut: días y semanas en UTC; usar la zona del usuario si los cortes de medianoche molestan.
const diaDe = (fecha: Date) => fecha.toISOString().slice(0, 10);
const lunesDe = (fecha: Date) =>
	diaDe(new Date(fecha.getTime() - ((fecha.getUTCDay() + 6) % 7) * DIA));

const promedio = (valores: number[]) =>
	valores.length === 0
		? null
		: Math.round((valores.reduce((a, b) => a + b, 0) / valores.length) * 10) /
			10;

const horasDeCiclo = (t: TareaMetrica) =>
	t.iniciadaEn && t.completadaEn
		? (t.completadaEn.getTime() - t.iniciadaEn.getTime()) / HORA
		: null;

/** Agrupa por clave y devuelve las entradas ordenadas por clave. */
function agrupar<T, K extends string | number | null>(
	tareas: T[],
	clave: (t: T) => K,
): [K, T[]][] {
	const grupos = new Map<K, T[]>();
	for (const t of tareas) {
		const k = clave(t);
		grupos.set(k, [...(grupos.get(k) ?? []), t]);
	}
	return [...grupos].sort(([a], [b]) => String(a).localeCompare(String(b)));
}

const ciclo = (tareas: TareaMetrica[]): Tiempos => ({
	cicloHoras: promedio(
		tareas.map(horasDeCiclo).filter((h): h is number => h !== null),
	),
});

/**
 * Métricas de las tareas abiertas y de las completadas en el periodo (el repositorio
 * solo trae esas). `ahora` decide las vencidas y las estancadas.
 */
export function calcularMetricas(
	tareas: TareaMetrica[],
	ahora: Date,
): MetricasTareas {
	const hoy = diaDe(ahora);
	const completadas = tareas.filter(
		(t): t is TareaMetrica & { completadaEn: Date } =>
			t.estado === "completada" && t.completadaEn !== null,
	);
	const abiertas = tareas.filter((t) => abierta(t.estado));
	const conVencimiento = completadas.filter((t) => t.fechaVencimiento);
	const responsables = new Set(tareas.flatMap((t) => t.responsableIds));
	const limiteEstancada = ahora.getTime() - DIAS_ESTANCADA * DIA;

	return {
		entregas: {
			porSemana: agrupar(completadas, (t) => lunesDe(t.completadaEn)).map(
				([semana, grupo]) => ({ semana, completadas: grupo.length }),
			),
			porProyecto: agrupar(completadas, (t) => t.proyectoId).map(
				([proyectoId, grupo]) => ({
					proyectoId,
					completadas: grupo.length,
					...ciclo(grupo),
				}),
			),
			porOrganizacion: agrupar(completadas, (t) => t.organizacionId).map(
				([organizacionId, grupo]) => ({
					organizacionId,
					completadas: grupo.length,
				}),
			),
		},
		personas: [...responsables]
			.sort((a, b) => a - b)
			.map((usuarioId) => {
				const suyas = completadas.filter((t) =>
					t.responsableIds.includes(usuarioId),
				);
				return {
					usuarioId,
					completadas: suyas.length,
					abiertas: abiertas.filter((t) => t.responsableIds.includes(usuarioId))
						.length,
					...ciclo(suyas),
				};
			}),
		tiempos: {
			...ciclo(completadas),
			revisionHoras: promedio(
				completadas.flatMap((t) =>
					t.revisionEn && t.revisionEn <= t.completadaEn
						? [(t.completadaEn.getTime() - t.revisionEn.getTime()) / HORA]
						: [],
				),
			),
			aTiempo:
				conVencimiento.length === 0
					? null
					: Math.round(
							(conVencimiento.filter(
								(t) => diaDe(t.completadaEn) <= (t.fechaVencimiento ?? ""),
							).length /
								conVencimiento.length) *
								100,
						) / 100,
			conVencimiento: conVencimiento.length,
		},
		salud: {
			abiertas: abiertas.length,
			vencidas: abiertas.filter(
				(t) => t.fechaVencimiento !== null && t.fechaVencimiento < hoy,
			).length,
			bloqueadas: abiertas.filter((t) => t.bloqueada).length,
			// Las personales no tienen responsables: no cuentan.
			sinResponsable: abiertas.filter(
				(t) => t.organizacionId !== null && t.responsableIds.length === 0,
			).length,
			estancadas: abiertas.filter(
				(t) => t.ultimaActividad.getTime() < limiteEstancada,
			).length,
		},
		actividad: agrupar(completadas, (t) => diaDe(t.completadaEn)).map(
			([dia, grupo]) => ({ dia, completadas: grupo.length }),
		),
	};
}
