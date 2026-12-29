import { z } from "@hono/zod-openapi";
import {
	ESTADOS_TICKET,
	PRIORIDADES_TICKET,
	TIPOS_TICKET,
} from "../../../domain/Ticket";

const idTexto = z
	.string()
	.regex(/^\d{1,9}$/, "El ID debe ser un número válido")
	.transform(Number);
const id = z.number().int().positive();

export const organizacionParamSchema = z.object({ organizacionId: idTexto });
export const ticketParamsSchema = organizacionParamSchema.extend({
	id: idTexto,
});
export const archivoTicketParamsSchema = ticketParamsSchema.extend({
	archivoId: idTexto,
});
export const tareaTicketParamsSchema = ticketParamsSchema.extend({
	tareaId: idTexto,
});

export const obtenerTicketsSchema = z.object({
	pagina: idTexto
		.refine((n) => n > 0)
		.optional()
		.default(1),
	limite: idTexto
		.refine((n) => n > 0 && n <= 100)
		.optional()
		.default(20),
	proyectoId: idTexto.optional(),
	estado: z.enum(ESTADOS_TICKET).optional(),
	prioridad: z.enum(PRIORIDADES_TICKET).optional(),
	tipo: z.enum(TIPOS_TICKET).optional(),
	asignadoAId: idTexto.optional(),
	clienteId: idTexto.optional(),
	sinAsignar: z
		.literal("true")
		.transform(() => true)
		.optional(),
	busqueda: z.string().trim().min(1).max(128).optional(),
	numero: idTexto.optional(),
});

export const crearTicketSchema = z.object({
	titulo: z.string().trim().min(1, "El título es obligatorio").max(255),
	descripcion: z.string().max(100_000).optional(),
	tipo: z.enum(TIPOS_TICKET),
	prioridad: z.enum(PRIORIDADES_TICKET).optional(),
	proyectoId: id.optional(),
	/** Solo el equipo, y obligatorio: en nombre de quién. */
	clienteId: id.optional(),
	categoriaId: id.optional(),
});

export const actualizarTicketSchema = z.object({
	estado: z.enum(ESTADOS_TICKET).optional(),
	prioridad: z.enum(PRIORIDADES_TICKET).optional(),
	categoriaId: id.nullable().optional(),
	asignadoAId: id.nullable().optional(),
});

export const responderTicketSchema = z.object({
	contenido: z.string().trim().min(1, "El mensaje está vacío").max(100_000),
	/** Nota que el cliente nunca ve. Solo el equipo. */
	interno: z.boolean().optional(),
});

export const subirArchivoTicketQuerySchema = z.object({
	mensajeId: idTexto.optional(),
});

export const vincularTareaSchema = z.object({ tareaId: id });

export const convertirTicketSchema = z.object({
	proyectoId: id.optional(),
	equipoId: id.optional(),
	organizacionId: id.optional(),
});

export const categoriaTicketParamsSchema = organizacionParamSchema.extend({
	id: idTexto,
});
export const categoriaTicketSchema = z.object({
	nombre: z.string().trim().min(1, "El nombre es obligatorio").max(64),
});

// ── Respuestas (sólo documentación OpenAPI) ──────────────────────────────────

const referencia = z
	.object({ id: z.number().int(), nombre: z.string() })
	.nullable();
const fecha = z.string().openapi({ format: "date-time" });

const ticket = {
	id: z.number().int(),
	organizacionId: z.number().int(),
	numero: z.number().int().openapi({ example: 123 }),
	titulo: z.string(),
	descripcion: z.string(),
	tipo: z.enum(TIPOS_TICKET),
	prioridad: z.enum(PRIORIDADES_TICKET),
	estado: z.enum(ESTADOS_TICKET),
	proyecto: referencia,
	createdAt: fecha,
	resueltoEn: fecha.nullable(),
	cerradoEn: fecha.nullable(),
	categoria: referencia.optional(),
	creadoPor: referencia.optional(),
	asignadoA: referencia.optional(),
	primeraRespuestaEn: fecha.nullable().optional(),
};

export const ticketDtoSchema = z.object(ticket).openapi("TicketDto");

export const paginaTicketsSchema = z.object({
	datos: z.array(ticketDtoSchema),
	pagina: z.number().int(),
	totalElementos: z.number().int(),
	totalPaginas: z.number().int(),
});

export const mensajeTicketDtoSchema = z
	.object({
		id: z.number().int(),
		contenido: z.string(),
		createdAt: fecha,
		autor: z.string().nullable(),
		esPropio: z.boolean(),
		interno: z.boolean().optional(),
	})
	.openapi("MensajeTicketDto");

export const detalleTicketDtoSchema = z
	.object({
		...ticket,
		mensajes: z.array(mensajeTicketDtoSchema),
		eventos: z
			.array(
				z.object({
					id: z.number().int(),
					tipo: z.string(),
					datos: z.unknown(),
					createdAt: fecha,
					actor: referencia,
				}),
			)
			.optional(),
		tareas: z
			.array(
				z.object({
					id: z.number().int(),
					titulo: z.string(),
					estado: z.string(),
				}),
			)
			.optional(),
	})
	.openapi("DetalleTicketDto");

export const archivoTicketDtoSchema = z
	.object({
		id: z.number().int(),
		nombre: z.string(),
		tipo: z.string(),
		bytes: z.number().int(),
		url: z.string(),
		mensajeId: z.number().int().nullable(),
		autor: z.string(),
		createdAt: fecha,
	})
	.openapi("ArchivoTicketDto");

export const tareaConvertidaSchema = z.object({ tareaId: z.number().int() });

const opcion = z.object({ id: z.number().int(), nombre: z.string() });

export const categoriaTicketDtoSchema = opcion.openapi("CategoriaTicketDto");

export const accesosClienteSchema = z.array(
	opcion
		.extend({ proyectos: z.array(opcion), categorias: z.array(opcion) })
		.openapi("AccesoClienteTicketDto"),
);
