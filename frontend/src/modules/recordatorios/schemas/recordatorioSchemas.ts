import { z } from "zod";
import type {
	CrearRecordatorioPayload,
	RecordatorioDto,
	TipoRepeticion,
} from "../api/recordatoriosApi";

export const TIPOS_REPETICION: { valor: TipoRepeticion; etiqueta: string }[] = [
	{ valor: "una_vez", etiqueta: "Una sola vez" },
	{ valor: "diaria", etiqueta: "Diaria" },
	{ valor: "semanal", etiqueta: "Semanal" },
	{ valor: "mensual", etiqueta: "Mensual" },
	{ valor: "anual", etiqueta: "Anual" },
];

export const recordatorioFormSchema = z
	.object({
		titulo: z
			.string()
			.trim()
			.min(1, "El título es obligatorio")
			.max(255, "Máximo 255 caracteres"),
		descripcion: z.string().max(5_000, "Máximo 5000 caracteres"),
		organizacionId: z.string(),
		paraTodos: z.boolean(),
		destinatarioIds: z.array(z.number().int().positive()),
		zonaHoraria: z.string().trim().min(1, "La zona horaria es obligatoria"),
		fechaInicio: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/, "Elige una fecha válida"),
		horaLocal: z
			.string()
			.regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Elige una hora válida"),
		tipoRepeticion: z.enum([
			"una_vez",
			"diaria",
			"semanal",
			"mensual",
			"anual",
		]),
		intervalo: z.string(),
		diasSemana: z.array(z.number().int().min(1).max(7)),
		modoFin: z.enum(["nunca", "fecha", "repeticiones"]),
		fechaFin: z.string(),
		maxRepeticiones: z.string(),
	})
	.superRefine((datos, ctx) => {
		if (
			datos.organizacionId !== "" &&
			!datos.paraTodos &&
			datos.destinatarioIds.length === 0
		) {
			ctx.addIssue({
				code: "custom",
				path: ["destinatarioIds"],
				message: "Elige al menos un destinatario o marca toda la organización",
			});
		}

		if (datos.tipoRepeticion !== "una_vez") {
			const intervalo = Number(datos.intervalo);
			if (!Number.isInteger(intervalo) || intervalo < 1 || intervalo > 365) {
				ctx.addIssue({
					code: "custom",
					path: ["intervalo"],
					message: "El intervalo debe estar entre 1 y 365",
				});
			}

			if (datos.tipoRepeticion === "semanal" && datos.diasSemana.length === 0) {
				ctx.addIssue({
					code: "custom",
					path: ["diasSemana"],
					message: "Elige al menos un día de la semana",
				});
			}

			if (datos.modoFin === "fecha") {
				if (!/^\d{4}-\d{2}-\d{2}$/.test(datos.fechaFin)) {
					ctx.addIssue({
						code: "custom",
						path: ["fechaFin"],
						message: "Elige una fecha de fin válida",
					});
				} else if (datos.fechaFin < datos.fechaInicio) {
					ctx.addIssue({
						code: "custom",
						path: ["fechaFin"],
						message: "La fecha de fin no puede ser anterior al inicio",
					});
				}
			}

			if (datos.modoFin === "repeticiones") {
				const max = Number(datos.maxRepeticiones);
				if (!Number.isInteger(max) || max < 1 || max > 10_000) {
					ctx.addIssue({
						code: "custom",
						path: ["maxRepeticiones"],
						message: "Indica un número entre 1 y 10000",
					});
				}
			}
		}
	});

export type RecordatorioFormValues = z.infer<typeof recordatorioFormSchema>;

export function zonaNavegador(): string {
	try {
		return (
			Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Mexico_City"
		);
	} catch {
		return "America/Mexico_City";
	}
}

export function fechaLocalHoy(): string {
	const ahora = new Date();
	const y = ahora.getFullYear();
	const m = String(ahora.getMonth() + 1).padStart(2, "0");
	const d = String(ahora.getDate()).padStart(2, "0");
	return `${y}-${m}-${d}`;
}

export function recordatorioFormVacio(
	organizacionId?: number,
): RecordatorioFormValues {
	return {
		titulo: "",
		descripcion: "",
		organizacionId: organizacionId ? String(organizacionId) : "",
		paraTodos: true,
		destinatarioIds: [],
		zonaHoraria: zonaNavegador(),
		fechaInicio: fechaLocalHoy(),
		horaLocal: "09:00",
		tipoRepeticion: "una_vez",
		intervalo: "1",
		diasSemana: [1],
		modoFin: "nunca",
		fechaFin: "",
		maxRepeticiones: "5",
	};
}

export function recordatorioAFormValues(
	r: RecordatorioDto,
): RecordatorioFormValues {
	const modoFin: RecordatorioFormValues["modoFin"] = r.fechaFin
		? "fecha"
		: r.maxRepeticiones
			? "repeticiones"
			: "nunca";

	return {
		titulo: r.titulo,
		descripcion: r.descripcion,
		organizacionId: r.organizacionId ? String(r.organizacionId) : "",
		paraTodos: r.paraTodos,
		destinatarioIds: r.destinatarioIds,
		zonaHoraria: r.zonaHoraria,
		fechaInicio: r.fechaInicio,
		horaLocal: r.horaLocal,
		tipoRepeticion: r.tipoRepeticion,
		intervalo: String(r.intervalo),
		diasSemana: r.diasSemana.length > 0 ? r.diasSemana : [1],
		modoFin,
		fechaFin: r.fechaFin ?? "",
		maxRepeticiones: r.maxRepeticiones ? String(r.maxRepeticiones) : "5",
	};
}

export function formValuesAPayload(
	values: RecordatorioFormValues,
): CrearRecordatorioPayload {
	const esOrg = values.organizacionId !== "";
	const esRepetitivo = values.tipoRepeticion !== "una_vez";

	return {
		titulo: values.titulo.trim(),
		descripcion: values.descripcion.trim(),
		organizacionId: esOrg ? Number(values.organizacionId) : null,
		paraTodos: esOrg ? values.paraTodos : false,
		destinatarioIds: esOrg && !values.paraTodos ? values.destinatarioIds : [],
		zonaHoraria: values.zonaHoraria.trim(),
		fechaInicio: values.fechaInicio,
		horaLocal: values.horaLocal,
		tipoRepeticion: values.tipoRepeticion,
		intervalo: esRepetitivo ? Number(values.intervalo) : 1,
		diasSemana: values.tipoRepeticion === "semanal" ? values.diasSemana : [],
		fechaFin:
			esRepetitivo && values.modoFin === "fecha" ? values.fechaFin : null,
		maxRepeticiones:
			esRepetitivo && values.modoFin === "repeticiones"
				? Number(values.maxRepeticiones)
				: null,
	};
}
