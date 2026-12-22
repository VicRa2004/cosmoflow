import { z } from "zod";
import type { PlantillaTareaDto } from "@/modules/plantillas/api/plantillasApi";
import type {
	EstadoTarea,
	OrdenTareas,
	PrioridadTarea,
	RecurrenciaTarea,
	TareaDto,
} from "../api/tareasApi";

export const ETIQUETAS_ORDEN_TAREA: Record<OrdenTareas, string> = {
	vencimiento: "Vencimiento más próximo",
	vencimiento_desc: "Vencimiento más lejano",
	recientes: "Más recientes",
	antiguas: "Más antiguas",
};

export const ETIQUETAS_ESTADO: Record<EstadoTarea, string> = {
	pendiente: "Pendiente",
	en_progreso: "En progreso",
	en_revision: "En revisión",
	completada: "Completada",
	cancelada: "Cancelada",
};

export const ETIQUETAS_PRIORIDAD: Record<PrioridadTarea, string> = {
	baja: "Baja",
	media: "Media",
	alta: "Alta",
};

export const ETIQUETAS_RECURRENCIA: Record<RecurrenciaTarea, string> = {
	diaria: "Diaria",
	semanal: "Semanal",
	mensual: "Mensual",
};

export const estados = Object.keys(ETIQUETAS_ESTADO) as [
	EstadoTarea,
	...EstadoTarea[],
];
export const prioridades = Object.keys(ETIQUETAS_PRIORIDAD) as [
	PrioridadTarea,
	...PrioridadTarea[],
];
export const recurrencias = Object.keys(ETIQUETAS_RECURRENCIA) as [
	RecurrenciaTarea,
	...RecurrenciaTarea[],
];

const idSearch = z.coerce.number().int().positive().optional().catch(undefined);

/**
 * `?organizacionId=` solo: tareas de la organización sin equipo ni proyecto;
 * con `&equipoId=` o `&proyectoId=`, las de ese equipo o proyecto (lista y alta).
 * La organización sirve también para sus tags y miembros.
 */
export const contextoTareaSearch = z.object({
	organizacionId: idSearch,
	equipoId: idSearch,
	proyectoId: idSearch,
});

export type ContextoTareaSearch = z.infer<typeof contextoTareaSearch>;

/** Alta: el contexto y, si viene, la plantilla con la que se rellena (#175). */
export const nuevaTareaSearch = contextoTareaSearch.extend({
	plantillaId: idSearch,
});

export type NuevaTareaSearch = z.infer<typeof nuevaTareaSearch>;

/**
 * Lista de `/tareas`: un contexto, `?asignadas=true` (en las que se es responsable)
 * `?asignadasPorMi=true` (las que se asignaron a otros) o `?porRevisar=true`
 * (las «En revisión» que le toca revisar).
 */
export const listaTareasSearch = contextoTareaSearch.extend({
	asignadas: z.literal(true).optional().catch(undefined),
	asignadasPorMi: z.literal(true).optional().catch(undefined),
	porRevisar: z.literal(true).optional().catch(undefined),
	/** Kanban por estado en lugar de la tabla. */
	vista: z.literal("tablero").optional().catch(undefined),
});

export type ListaTareasSearch = z.infer<typeof listaTareasSearch>;

/** `<input type="date">` da "" o `AAAA-MM-DD`; "" vacía la fecha. */
const dia = z.string().transform((v) => v || null);

/** Valida lo que se escribe en el formulario y lo convierte al cuerpo de la API. */
export const tareaFormSchema = z
	.object({
		titulo: z.string().trim().min(1, "Obligatorio").max(255, "Máximo 255"),
		contenido: z.string(),
		estado: z.enum(estados),
		prioridad: z.enum(prioridades),
		fechaInicio: dia,
		fechaVencimiento: dia,
		// "" = sin color: se envía `null` para quitarlo.
		color: z.string().transform((v) => v || null),
		tagIds: z.array(z.number()),
		responsableIds: z.array(z.number()),
		// "" = sin revisor: revisa quien la asignó.
		revisorId: z.string().transform((v) => (v ? Number(v) : null)),
		// Reemplaza el conjunto (#229): `[]` no depende de ninguna.
		dependeDeIds: z.array(z.number()),
		// "" = no se repite: `null` la quita.
		recurrencia: z
			.union([z.literal(""), z.enum(recurrencias)])
			.transform((v) => (v === "" ? null : v)),
		subtareas: z
			.array(
				z.object({
					id: z.number().optional(),
					titulo: z.string(),
					completada: z.boolean(),
				}),
			)
			.transform((lista) =>
				lista
					.map((s) => ({ ...s, titulo: s.titulo.trim() }))
					.filter((s) => s.titulo.length > 0),
			),
	})
	.refine(
		(t) =>
			!t.fechaInicio ||
			!t.fechaVencimiento ||
			t.fechaInicio <= t.fechaVencimiento,
		{
			message: "Debe ser igual o posterior al inicio",
			path: ["fechaVencimiento"],
		},
	);

export type TareaFormValues = z.input<typeof tareaFormSchema>;

/** AAAA-MM-DD en hora local, `dias` después de hoy. */
const diaDesdeHoy = (dias: number) => {
	const fecha = new Date();
	fecha.setDate(fecha.getDate() + dias);
	return fecha.toLocaleDateString("sv-SE");
};

/** Una tarea nueva empieza hoy y vence a los 4 días. */
export const tareaFormVacio = (): TareaFormValues => ({
	titulo: "",
	contenido: "",
	estado: "pendiente",
	prioridad: "media",
	fechaInicio: diaDesdeHoy(0),
	fechaVencimiento: diaDesdeHoy(4),
	color: "",
	tagIds: [],
	responsableIds: [],
	revisorId: "",
	dependeDeIds: [],
	recurrencia: "",
	subtareas: [],
});

export const tareaAFormValues = (dto: TareaDto): TareaFormValues => ({
	titulo: dto.titulo,
	contenido: dto.contenido,
	estado: dto.estado,
	prioridad: dto.prioridad,
	fechaInicio: dto.fechaInicio ?? "",
	fechaVencimiento: dto.fechaVencimiento ?? "",
	color: dto.color ?? "",
	tagIds: dto.tagIds,
	responsableIds: dto.responsableIds,
	revisorId: dto.revisorId ? String(dto.revisorId) : "",
	dependeDeIds: dto.dependeDeIds,
	recurrencia: dto.recurrencia ?? "",
	subtareas: dto.subtareas.map((s) => ({
		id: s.id,
		titulo: s.titulo,
		completada: s.completada,
	})),
});

/** Una tarea nueva con lo que trae la plantilla; las fechas, las de siempre. */
export const plantillaAFormValues = (
	plantilla: PlantillaTareaDto,
): TareaFormValues => ({
	...tareaFormVacio(),
	titulo: plantilla.titulo,
	contenido: plantilla.contenido,
	prioridad: plantilla.prioridad,
	color: plantilla.color ?? "",
	subtareas: plantilla.subtareas.map((titulo) => ({
		titulo,
		completada: false,
	})),
});
