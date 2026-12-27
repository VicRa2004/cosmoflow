import { z } from "zod";
import {
	ESTADOS_TAREA,
	ORDENES_TAREA,
	PRIORIDADES_TAREA,
	RECURRENCIAS_TAREA,
} from "@/modules/tarea";
import {
	adjuntosDe,
	aplicarCambiosLista,
	color,
	compactarPaginaTareas,
	consulta,
	destino,
	dia,
	id,
	paginacion,
	type Registrador,
	resultado,
} from "./comun";

/** Lo que la API admite al crear y al actualizar, salvo el título. */
const camposTarea = {
	contenido: z.string().optional().describe("Descripción en Markdown"),
	estado: z.enum(ESTADOS_TAREA).optional(),
	prioridad: z.enum(PRIORIDADES_TAREA).optional(),
	fechaInicio: dia,
	fechaVencimiento: dia,
	color: color.optional(),
	tagIds: z.array(id).max(50).optional().describe("Reemplaza todos los tags"),
	responsableIds: z
		.array(id)
		.max(50)
		.optional()
		.describe(
			"Reemplaza todos los responsables; solo en tareas compartidas. Para añadir/quitar sin sobrescribir usa agregarResponsableIds/quitarResponsableIds",
		),
	revisorId: id
		.nullable()
		.optional()
		.describe(
			"Solo en tareas de equipo o proyecto: miembro que aprueba o devuelve la revisión; null, quien la asignó",
		),
	dependeDeIds: z
		.array(id)
		.max(50)
		.optional()
		.describe(
			"Tareas del mismo sitio de las que depende (sin ciclos); reemplaza la lista, [] la vacía",
		),
	recurrencia: z
		.enum(RECURRENCIAS_TAREA)
		.nullable()
		.optional()
		.describe("Al completarla se crea la siguiente; null la quita"),
	subtareas: z
		.array(
			z.object({
				id: id
					.optional()
					.describe("Subtarea existente que se edita (conserva su id)"),
				titulo: z.string().min(1).max(255),
				completada: z.boolean().optional(),
			}),
		)
		.max(100)
		.optional()
		.describe(
			"Reemplaza la checklist en orden: manda todas, con su id las que ya existen; las que falten se borran",
		),
};

const incluirContenido = z
	.boolean()
	.default(false)
	.describe(
		"false por defecto: omite `contenido` Markdown para ahorrar tokens; pasa true solo si necesitas la descripción completa en el listado",
	);

export function registrarTareas(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"listar_pendientes",
		{
			description:
				"Tareas pendientes y en progreso del usuario (personales y en las que es responsable), por vencimiento más próximo. Con todas=true, todo lo que ve (también organizaciones, equipos y proyectos). Por defecto omite `contenido` para ahorrar tokens.",
			inputSchema: {
				...paginacion,
				todas: z
					.boolean()
					.optional()
					.describe("Incluir las de organizaciones, equipos y proyectos"),
				incluirContenido,
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/tareas/pendientes"]] },
		({ todas, incluirContenido: conTexto, ...args }) =>
			resultado(async () => {
				const respuesta = await api(
					"GET",
					`/api/tareas/pendientes?${consulta({
						...args,
						todas: todas ? "true" : undefined,
						incluirContenido: conTexto ? undefined : "false",
					})}`,
				);
				return conTexto ? respuesta : compactarPaginaTareas(respuesta);
			}),
	);

	reg.tool(
		"listar_tareas",
		{
			description:
				"Lista tareas (sin `contenido` por defecto para ahorrar tokens). Sin destino, las personales; con organizacionId solo, las de la organización; con equipoId o proyectoId, las de ese sitio; asignadas=true, donde es responsable; asignadasPorMi=true, las que asignó; porRevisar=true, «En revisión» que le toca revisar.",
			inputSchema: {
				...destino,
				asignadas: z.boolean().optional(),
				asignadasPorMi: z.boolean().optional(),
				porRevisar: z.boolean().optional(),
				busqueda: z.string().min(1).max(128).optional(),
				estado: z.enum(ESTADOS_TAREA).optional(),
				orden: z.enum(ORDENES_TAREA).optional(),
				tagId: id.optional(),
				responsableId: id
					.optional()
					.describe("Solo las que tienen a este miembro como responsable"),
				incluirContenido,
				...paginacion,
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/tareas"]] },
		({
			asignadas,
			asignadasPorMi,
			porRevisar,
			incluirContenido: conTexto,
			...args
		}) =>
			resultado(async () => {
				const respuesta = await api(
					"GET",
					`/api/tareas?${consulta({
						...args,
						asignadas: asignadas ? "true" : undefined,
						asignadasPorMi: asignadasPorMi ? "true" : undefined,
						porRevisar: porRevisar ? "true" : undefined,
						incluirContenido: conTexto ? undefined : "false",
					})}`,
				);
				return conTexto ? respuesta : compactarPaginaTareas(respuesta);
			}),
	);

	reg.tool(
		"obtener_tarea",
		{
			description:
				"Una tarea por id, con su descripción completa y sus archivos adjuntos.",
			inputSchema: { id },
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/tareas/1"]] },
		({ id }) =>
			resultado(async () => ({
				...((await api("GET", `/api/tareas/${id}`)) as object),
				adjuntos: await adjuntosDe(api, { recurso: "tareas", id }),
			})),
	);

	reg.tool(
		"crear_tarea",
		{
			description:
				"Crea una tarea. Sin destino es personal; si no, de la organización, de un equipo o de un proyecto (solo uno).",
			inputSchema: {
				titulo: z.string().min(1).max(255),
				...camposTarea,
				...destino,
			},
		},
		{ rutas: [["POST", "/api/tareas"]] },
		(args) => resultado(() => api("POST", "/api/tareas", args)),
	);

	reg.tool(
		"actualizar_tarea",
		{
			description:
				"Cambia las propiedades indicadas de una tarea; las omitidas no se tocan. Para añadir o quitar tags/responsables sin perder los existentes, usa agregarTagIds/quitarTagIds o agregarResponsableIds/quitarResponsableIds.",
			inputSchema: {
				id,
				titulo: z.string().min(1).max(255).optional(),
				versionEsperada: id
					.optional()
					.describe(
						"Versión vigente de la tarea (campo `version`): si alguien la editó antes, responde 409 CONFLICTO_VERSION con el estado actual",
					),
				...camposTarea,
				agregarTagIds: z
					.array(id)
					.max(50)
					.optional()
					.describe(
						"Añade tags sin perder los existentes (no combinar con tagIds)",
					),
				quitarTagIds: z
					.array(id)
					.max(50)
					.optional()
					.describe("Quita tags sin tocar los demás (no combinar con tagIds)"),
				agregarResponsableIds: z
					.array(id)
					.max(50)
					.optional()
					.describe(
						"Añade responsables sin perder los existentes (no combinar con responsableIds)",
					),
				quitarResponsableIds: z
					.array(id)
					.max(50)
					.optional()
					.describe(
						"Quita responsables sin tocar los demás (no combinar con responsableIds)",
					),
			},
			annotations: { idempotentHint: true },
		},
		{ rutas: [["PUT", "/api/tareas/1"]] },
		({
			id,
			agregarTagIds,
			quitarTagIds,
			agregarResponsableIds,
			quitarResponsableIds,
			...cambios
		}) =>
			resultado(async () => {
				const cambiaTags =
					agregarTagIds !== undefined || quitarTagIds !== undefined;
				const cambiaResp =
					agregarResponsableIds !== undefined ||
					quitarResponsableIds !== undefined;
				if (cambiaTags && cambios.tagIds !== undefined) {
					throw new Error(
						"No combines tagIds con agregarTagIds o quitarTagIds",
					);
				}
				if (cambiaResp && cambios.responsableIds !== undefined) {
					throw new Error(
						"No combines responsableIds con agregarResponsableIds o quitarResponsableIds",
					);
				}
				const payload: Record<string, unknown> = { ...cambios };
				if (cambiaTags || cambiaResp) {
					const actual = (await api("GET", `/api/tareas/${id}`)) as {
						tagIds?: number[];
						responsableIds?: number[];
						version?: number;
					};
					if (cambiaTags) {
						payload.tagIds = aplicarCambiosLista(
							actual.tagIds ?? [],
							agregarTagIds,
							quitarTagIds,
						);
					}
					if (cambiaResp) {
						payload.responsableIds = aplicarCambiosLista(
							actual.responsableIds ?? [],
							agregarResponsableIds,
							quitarResponsableIds,
						);
					}
					if (
						payload.versionEsperada === undefined &&
						typeof actual.version === "number"
					) {
						payload.versionEsperada = actual.version;
					}
				}
				return api("PUT", `/api/tareas/${id}`, payload);
			}),
	);
}
