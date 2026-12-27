import { z } from "zod";
import {
	adjuntosDe,
	color,
	consulta,
	id,
	paginacion,
	type Registrador,
	resultado,
} from "./comun";

/** Lo que la API admite al crear y al actualizar una nota, salvo el título. */
const camposNota = {
	contenido: z.string().max(100_000).optional().describe("Markdown"),
	color: color.optional(),
	isFijada: z.boolean().optional(),
	tagIds: z.array(id).max(50).optional().describe("Reemplaza los tags"),
	carpetaId: id
		.nullable()
		.optional()
		.describe("Carpeta de listar_carpetas; null la saca a la raíz"),
};

export function registrarNotas(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"buscar_notas",
		{
			description:
				"Busca o lista notas personales o, con proyectoId, de un proyecto. Admite filtros por texto, carpetaId, tagId y fijada.",
			inputSchema: {
				busqueda: z.string().min(1).max(128).optional(),
				proyectoId: id
					.optional()
					.describe("Notas de este proyecto; sin él, personales"),
				carpetaId: id.optional().describe("Solo las que están en esta carpeta"),
				tagId: id.optional(),
				fijada: z.boolean().optional(),
				...paginacion,
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/notas"]] },
		({ fijada, ...args }) =>
			resultado(() =>
				api(
					"GET",
					`/api/notas?${consulta({
						...args,
						fijada: fijada ? "true" : undefined,
					})}`,
				),
			),
	);

	reg.tool(
		"listar_indice_notas",
		{
			description:
				"Lista todas las notas personales o de un proyecto SIN su contenido Markdown (solo id, título, carpeta, color y fechas): ideal para explorar la base de conocimiento con mínimo consumo de tokens.",
			inputSchema: {
				proyectoId: id
					.optional()
					.describe("Notas de este proyecto; sin él, personales"),
				busqueda: z.string().min(1).max(128).optional(),
				tagId: id.optional(),
				fijada: z.boolean().optional(),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/notas/indice"]] },
		({ fijada, ...args }) =>
			resultado(() =>
				api(
					"GET",
					`/api/notas/indice?${consulta({
						...args,
						fijada: fijada ? "true" : undefined,
					})}`,
				),
			),
	);

	reg.tool(
		"obtener_nota",
		{
			description:
				"Una nota por id, con su contenido completo y sus archivos adjuntos.",
			inputSchema: { id },
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/notas/1"]] },
		({ id }) =>
			resultado(async () => ({
				...((await api("GET", `/api/notas/${id}`)) as object),
				adjuntos: await adjuntosDe(api, { recurso: "notas", id }),
			})),
	);

	reg.tool(
		"enlaces_entrantes_nota",
		{
			description:
				"Backlinks: notas del mismo ámbito (personales o del proyecto) que enlazan a esta nota con [[Título]].",
			inputSchema: { id },
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/notas/1/enlaces-entrantes"]] },
		({ id }) =>
			resultado(() => api("GET", `/api/notas/${id}/enlaces-entrantes`)),
	);

	reg.tool(
		"listar_versiones_nota",
		{
			description:
				"Historial de versiones anteriores de una nota (id, título y fecha, sin contenido), la más reciente primero.",
			inputSchema: { id },
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/notas/1/versiones"]] },
		({ id }) => resultado(() => api("GET", `/api/notas/${id}/versiones`)),
	);

	reg.tool(
		"obtener_version_nota",
		{
			description:
				"Obtiene el contenido completo de una versión anterior específica de una nota.",
			inputSchema: {
				id: id.describe("ID de la nota"),
				versionId: id.describe("ID de la versión (de listar_versiones_nota)"),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/notas/1/versiones/1"]] },
		({ id, versionId }) =>
			resultado(() => api("GET", `/api/notas/${id}/versiones/${versionId}`)),
	);

	reg.tool(
		"crear_nota",
		{
			description: "Crea una nota personal o, con proyectoId, de un proyecto.",
			inputSchema: {
				titulo: z.string().min(1).max(255),
				...camposNota,
				proyectoId: id.optional(),
			},
		},
		{ rutas: [["POST", "/api/notas"]] },
		(args) => resultado(() => api("POST", "/api/notas", args)),
	);

	reg.tool(
		"actualizar_nota",
		{
			description:
				"Cambia las propiedades indicadas de una nota; las omitidas no se tocan. Si solo quieres añadir o sustituir un fragmento sin reenviar todo el texto, usa editar_contenido.",
			inputSchema: {
				id,
				titulo: z.string().min(1).max(255).optional(),
				versionEsperada: id
					.optional()
					.describe(
						"Versión vigente de la nota (campo `version`): si alguien la editó antes, responde 409 CONFLICTO_VERSION con el estado actual",
					),
				...camposNota,
			},
			annotations: { idempotentHint: true },
		},
		{ rutas: [["PUT", "/api/notas/1"]] },
		({ id, ...cambios }) =>
			resultado(() => api("PUT", `/api/notas/${id}`, cambios)),
	);

	reg.tool(
		"eliminar_nota",
		{
			description:
				"Mueve una nota a la papelera; se puede restaurar con restaurar_nota.",
			inputSchema: { id },
			annotations: { destructiveHint: true },
		},
		{ rutas: [["DELETE", "/api/notas/1"]] },
		({ id }) => resultado(() => api("DELETE", `/api/notas/${id}`)),
	);

	reg.tool(
		"restaurar_nota",
		{
			description: "Saca una nota de la papelera.",
			inputSchema: { id },
			annotations: { idempotentHint: true },
		},
		{ rutas: [["POST", "/api/notas/papelera/1/restaurar"]] },
		({ id }) =>
			resultado(() => api("POST", `/api/notas/papelera/${id}/restaurar`)),
	);

	reg.tool(
		"listar_carpetas",
		{
			description:
				"Carpetas de notas personales o, con proyectoId, las de un proyecto (sus ids sirven de carpetaId).",
			inputSchema: { proyectoId: id.optional() },
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/carpetas"]] },
		(args) => resultado(() => api("GET", `/api/carpetas?${consulta(args)}`)),
	);

	reg.tool(
		"crear_carpeta",
		{
			description:
				"Crea una carpeta de notas personal o, con proyectoId, de un proyecto.",
			inputSchema: {
				nombre: z.string().min(1).max(120),
				padreId: id.optional().describe("Carpeta dentro de la que va"),
				proyectoId: id.optional(),
			},
		},
		{ rutas: [["POST", "/api/carpetas"]] },
		(args) => resultado(() => api("POST", "/api/carpetas", args)),
	);
}
