import { z } from "@hono/zod-openapi";

export const eliminarCuentaSchema = z.object({
	password: z.string().min(1, "La contraseña es obligatoria"),
});

const fecha = z.iso.datetime().nullable();

const tareaExportadaSchema = z.object({
	id: z.number().int(),
	titulo: z.string(),
	contenido: z.string(),
	estado: z.string(),
	prioridad: z.string(),
	fechaInicio: fecha,
	fechaVencimiento: fecha,
	organizacionId: z.number().int().nullable(),
	equipoId: z.number().int().nullable(),
	proyectoId: z.number().int().nullable(),
	subtareas: z.array(z.object({ titulo: z.string(), completada: z.boolean() })),
	createdAt: z.iso.datetime(),
	updatedAt: fecha,
});

const notaExportadaSchema = z.object({
	id: z.number().int(),
	titulo: z.string(),
	contenido: z.string(),
	sobre: z.unknown(),
	carpetaId: z.number().int().nullable(),
	organizacionId: z.number().int().nullable(),
	proyectoId: z.number().int().nullable(),
	createdAt: z.iso.datetime(),
	updatedAt: z.iso.datetime(),
});

const recordatorioExportadoSchema = z.object({
	id: z.number().int(),
	titulo: z.string(),
	descripcion: z.string(),
	estado: z.string(),
	zonaHoraria: z.string(),
	fechaInicio: z.iso.datetime(),
	horaLocal: z.string(),
	tipoRepeticion: z.string(),
	intervalo: z.number().int(),
	diasSemana: z.array(z.number().int()),
	fechaFin: fecha,
	maxRepeticiones: z.number().int().nullable(),
	organizacionId: z.number().int().nullable(),
	createdAt: z.iso.datetime(),
	updatedAt: fecha,
});

export const datosExportadosSchema = z
	.object({
		perfil: z.object({
			fechaNacimiento: z.iso.date().nullable(),
		}),
		tareas: z.array(tareaExportadaSchema),
		notas: z.array(notaExportadaSchema),
		carpetas: z.array(
			z.object({
				id: z.number().int(),
				nombre: z.string(),
				padreId: z.number().int().nullable(),
			}),
		),
		recordatorios: z.array(recordatorioExportadoSchema),
		tickets: z.array(
			z.object({
				id: z.number().int(),
				numero: z.number().int(),
				titulo: z.string(),
				descripcion: z.string(),
				estado: z.string(),
				organizacionId: z.number().int(),
				createdAt: z.iso.datetime(),
			}),
		),
		mensajesTicket: z.array(
			z.object({
				id: z.number().int(),
				ticketId: z.number().int(),
				contenido: z.string(),
				createdAt: z.iso.datetime(),
			}),
		),
	})
	.openapi("DatosExportados");
