import {
	type CallToolResult,
	type McpServer,
	ResourceTemplate,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import { env } from "@/core/config/env";
import { MIME_VISTA, uriVista, VISTAS, type Vista, vistaHtml } from "./vistas";

/** `cuerpo` va como JSON salvo un `FormData`, que viaja como multipart (archivos). */
export type Api = (
	metodo: "GET" | "POST" | "PUT" | "DELETE",
	ruta: string,
	cuerpo?: unknown,
) => Promise<unknown>;

const paginacion = {
	pagina: z.number().int().positive().default(1),
	limite: z.number().int().min(1).max(100).default(20),
};

const id = z.number().int().positive();
const dia = z.iso
	.date()
	.nullable()
	.optional()
	.describe("AAAA-MM-DD; null la quita");
// Copia de los de Tarea: el MCP no importa internos de otro módulo (dependency-cruiser).
const ESTADOS = [
	"pendiente",
	"en_progreso",
	"en_revision",
	"completada",
	"cancelada",
] as const;

// Copia de los de Recordatorio: el MCP no importa internos de otro módulo.
const ESTADOS_RECORDATORIO = ["activo", "pausado", "terminado"] as const;
const TIPOS_REPETICION = [
	"una_vez",
	"diaria",
	"semanal",
	"mensual",
	"anual",
] as const;

const destino = {
	organizacionId: id.optional(),
	equipoId: id.optional(),
	proyectoId: id.optional(),
};

const color = z
	.string()
	.regex(/^#[0-9a-fA-F]{6}$/)
	.nullable()
	.describe("#rrggbb; null lo quita");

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

/** Lo que la API admite al crear y al actualizar, salvo el título. */
const camposTarea = {
	contenido: z.string().optional().describe("Descripción en Markdown"),
	estado: z.enum(ESTADOS).optional(),
	prioridad: z.enum(["baja", "media", "alta"]).optional(),
	fechaInicio: dia,
	fechaVencimiento: dia,
	color: color.optional(),
	tagIds: z.array(id).max(50).optional().describe("Reemplaza los tags"),
	responsableIds: z
		.array(id)
		.max(50)
		.optional()
		.describe("Reemplaza los responsables; solo en tareas compartidas"),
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
		.enum(["diaria", "semanal", "mensual"])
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

/** Un fallo de la API se devuelve como resultado: así la IA lo lee y puede corregirlo. */
async function resultado(
	llamada: () => Promise<unknown>,
): Promise<CallToolResult> {
	try {
		const datos = await llamada();
		return {
			content: [{ type: "text", text: JSON.stringify(datos, null, 2) }],
			// Los clientes que lo leen se ahorran parsear el texto; solo objetos (spec MCP).
			...(esObjeto(datos) && { structuredContent: datos }),
		};
	} catch (error) {
		const text = error instanceof Error ? error.message : String(error);
		return { content: [{ type: "text", text }], isError: true };
	}
}

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
	typeof valor === "object" && valor !== null && !Array.isArray(valor);

/** Los opcionales ausentes no viajan: la API validaría `undefined` como texto. */
const consulta = (valores: Record<string, string | number | undefined>) => {
	const parametros = new URLSearchParams();
	for (const [clave, valor] of Object.entries(valores)) {
		if (valor !== undefined) parametros.set(clave, String(valor));
	}
	return parametros.toString();
};

/** Todo pasa por la API REST con el token del usuario: mismos permisos y validaciones, nunca más. */
export function registrarHerramientas(servidor: McpServer, api: Api): void {
	registrarExtras(servidor, api);
	registrarAdjuntos(servidor, api);
	registrarRecordatorios(servidor, api);
	registrarPrompts(servidor);
	registrarRecursos(servidor, api);
	registrarVistas(servidor, api);

	servidor.registerTool(
		"listar_pendientes",
		{
			description:
				"Tareas pendientes y en progreso del usuario (personales y en las que es responsable), por vencimiento más próximo. Con todas=true, todo lo que ve (también lo de sus organizaciones, equipos y proyectos).",
			inputSchema: {
				...paginacion,
				todas: z
					.boolean()
					.optional()
					.describe("Incluir las de organizaciones, equipos y proyectos"),
			},
			annotations: { readOnlyHint: true },
		},
		({ todas, ...args }) =>
			resultado(() =>
				api(
					"GET",
					`/api/tareas/pendientes?${consulta({ ...args, todas: todas ? "true" : undefined })}`,
				),
			),
	);

	servidor.registerTool(
		"listar_tareas",
		{
			description:
				"Lista tareas. Sin destino, las personales; con organizacionId solo, las de la organización (sin equipo ni proyecto); con equipoId o proyectoId, las de ese sitio; asignadas=true, en las que el usuario es responsable; asignadasPorMi=true, las que asignó a otros; porRevisar=true, las «En revisión» que le toca revisar.",
			inputSchema: {
				...destino,
				asignadas: z.boolean().optional(),
				asignadasPorMi: z.boolean().optional(),
				porRevisar: z.boolean().optional(),
				busqueda: z.string().min(1).max(128).optional(),
				estado: z.enum(ESTADOS).optional(),
				tagId: id.optional(),
				responsableId: id
					.optional()
					.describe("Solo las que tienen a este miembro como responsable"),
				...paginacion,
			},
			annotations: { readOnlyHint: true },
		},
		({ asignadas, asignadasPorMi, porRevisar, ...args }) =>
			resultado(() =>
				api(
					"GET",
					`/api/tareas?${consulta({
						...args,
						asignadas: asignadas ? "true" : undefined,
						asignadasPorMi: asignadasPorMi ? "true" : undefined,
						porRevisar: porRevisar ? "true" : undefined,
					})}`,
				),
			),
	);

	servidor.registerTool(
		"obtener_tarea",
		{
			description:
				"Una tarea por id, con su descripción completa y sus archivos adjuntos.",
			inputSchema: { id },
			annotations: { readOnlyHint: true },
		},
		({ id }) =>
			resultado(async () => ({
				...((await api("GET", `/api/tareas/${id}`)) as object),
				adjuntos: await adjuntosDe(api, { recurso: "tareas", id }),
			})),
	);

	servidor.registerTool(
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
		(args) => resultado(() => api("POST", "/api/tareas", args)),
	);

	servidor.registerTool(
		"actualizar_tarea",
		{
			description:
				"Cambia las propiedades indicadas de una tarea; las omitidas no se tocan. Sirve para asignar responsables (ids de miembros, solo en tareas compartidas).",
			inputSchema: {
				id,
				titulo: z.string().min(1).max(255).optional(),
				versionEsperada: id
					.optional()
					.describe(
						"Versión vigente de la tarea (campo `version`): si alguien la editó antes, responde 409 CONFLICTO_VERSION con el estado actual",
					),
				...camposTarea,
			},
			annotations: { idempotentHint: true },
		},
		({ id, ...cambios }) =>
			resultado(() => api("PUT", `/api/tareas/${id}`, cambios)),
	);

	servidor.registerTool(
		"mover_tarea",
		{
			description:
				"Mueve una tarea personal a una organización, un equipo o un proyecto (exactamente uno). No tiene vuelta atrás.",
			inputSchema: { id, ...destino },
		},
		({ id, ...destinos }) =>
			resultado(() => api("POST", `/api/tareas/${id}/mover`, destinos)),
	);

	servidor.registerTool(
		"listar_organizaciones",
		{
			description: "Organizaciones de las que el usuario es miembro.",
			inputSchema: paginacion,
			annotations: { readOnlyHint: true },
		},
		(args) =>
			resultado(() => api("GET", `/api/organizaciones?${consulta(args)}`)),
	);

	for (const [nombre, ruta, que] of [
		["listar_equipos", "equipos", "Equipos"],
		["listar_proyectos", "proyectos", "Proyectos"],
		[
			"listar_miembros",
			"miembros",
			"Miembros (sus ids sirven de responsables)",
		],
	] as const) {
		servidor.registerTool(
			nombre,
			{
				description: `${que} de una organización.`,
				inputSchema: { organizacionId: id },
				annotations: { readOnlyHint: true },
			},
			({ organizacionId }) =>
				resultado(() =>
					api("GET", `/api/organizaciones/${organizacionId}/${ruta}`),
				),
		);
	}

	servidor.registerTool(
		"listar_tags",
		{
			description:
				"Tags personales o, con organizacionId, los de la organización (para tagIds de sus tareas).",
			inputSchema: {
				organizacionId: id.optional(),
				nombre: z.string().min(1).max(128).optional(),
				...paginacion,
			},
			annotations: { readOnlyHint: true },
		},
		({ organizacionId, ...args }) =>
			resultado(() =>
				api(
					"GET",
					`${organizacionId ? `/api/organizaciones/${organizacionId}` : "/api"}/tags?${consulta(args)}`,
				),
			),
	);

	servidor.registerTool(
		"listar_plantillas",
		{
			description:
				"Plantillas de tareas personales o, con organizacionId, las de la organización. Para crear una tarea desde una, pasa sus campos a crear_tarea (cada subtarea como { titulo }).",
			inputSchema: { organizacionId: id.optional() },
			annotations: { readOnlyHint: true },
		},
		({ organizacionId }) =>
			resultado(() =>
				api(
					"GET",
					`${organizacionId ? `/api/organizaciones/${organizacionId}` : "/api"}/plantillas`,
				),
			),
	);

	servidor.registerTool(
		"completar_tarea",
		{
			description:
				"Marca una tarea como completada. En las de equipo o proyecto pasa a «en revisión» salvo que lo haga su revisor (revisorIds), que es quien la aprueba.",
			inputSchema: { id: z.number().int().positive() },
			annotations: { idempotentHint: true },
		},
		({ id }) =>
			resultado(() =>
				api("PUT", `/api/tareas/${id}`, { estado: "completada" }),
			),
	);

	servidor.registerTool(
		"comentar_tarea",
		{
			description:
				"Añade un comentario en Markdown a una tarea. Para mencionar a alguien: [@Nombre](mencion:<usuarioId>) (ids de listar_miembros); se avisa a los mencionados, responsables y creador.",
			inputSchema: {
				id: z.number().int().positive(),
				contenido: z.string().min(1).max(10_000),
			},
		},
		({ id, contenido }) =>
			resultado(() =>
				api("POST", `/api/tareas/${id}/comentarios`, { contenido }),
			),
	);

	servidor.registerTool(
		"listar_comentarios",
		{
			description:
				"Comentarios de una tarea, los más antiguos primero (50 por página).",
			inputSchema: {
				id: z.number().int().positive(),
				pagina: z.number().int().positive().optional(),
			},
			annotations: { readOnlyHint: true },
		},
		({ id, ...args }) =>
			resultado(() =>
				api("GET", `/api/tareas/${id}/comentarios?${consulta(args)}`),
			),
	);

	servidor.registerTool(
		"buscar_notas",
		{
			description:
				"Busca en las notas personales del usuario. Sin texto, las lista todas.",
			inputSchema: {
				busqueda: z.string().min(1).max(128).optional(),
				...paginacion,
			},
			annotations: { readOnlyHint: true },
		},
		(args) => resultado(() => api("GET", `/api/notas?${consulta(args)}`)),
	);

	servidor.registerTool(
		"crear_nota",
		{
			description: "Crea una nota personal o, con proyectoId, de un proyecto.",
			inputSchema: {
				titulo: z.string().min(1).max(255),
				...camposNota,
				proyectoId: id.optional(),
			},
		},
		(args) => resultado(() => api("POST", "/api/notas", args)),
	);

	servidor.registerTool(
		"obtener_nota",
		{
			description:
				"Una nota por id, con su contenido completo y sus archivos adjuntos.",
			inputSchema: { id },
			annotations: { readOnlyHint: true },
		},
		({ id }) =>
			resultado(async () => ({
				...((await api("GET", `/api/notas/${id}`)) as object),
				adjuntos: await adjuntosDe(api, { recurso: "notas", id }),
			})),
	);

	servidor.registerTool(
		"actualizar_nota",
		{
			description:
				"Cambia las propiedades indicadas de una nota; las omitidas no se tocan. El contenido se reemplaza entero.",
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
		({ id, ...cambios }) =>
			resultado(() => api("PUT", `/api/notas/${id}`, cambios)),
	);

	servidor.registerTool(
		"listar_carpetas",
		{
			description:
				"Carpetas de notas personales o, con proyectoId, las de un proyecto (sus ids sirven de carpetaId).",
			inputSchema: { proyectoId: id.optional() },
			annotations: { readOnlyHint: true },
		},
		(args) => resultado(() => api("GET", `/api/carpetas?${consulta(args)}`)),
	);

	servidor.registerTool(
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
		(args) => resultado(() => api("POST", "/api/carpetas", args)),
	);

	for (const [recurso, que] of [
		["tareas", "tarea"],
		["notas", "nota"],
	] as const) {
		servidor.registerTool(
			`eliminar_${que}`,
			{
				description: `Mueve una ${que} a la papelera; se puede restaurar con restaurar_${que}.`,
				inputSchema: { id },
				annotations: { destructiveHint: true },
			},
			({ id }) => resultado(() => api("DELETE", `/api/${recurso}/${id}`)),
		);

		servidor.registerTool(
			`restaurar_${que}`,
			{
				description: `Saca una ${que} de la papelera.`,
				inputSchema: { id },
				annotations: { idempotentHint: true },
			},
			({ id }) =>
				resultado(() =>
					api("POST", `/api/${recurso}/papelera/${id}/restaurar`),
				),
		);
	}

	servidor.registerTool(
		"listar_notificaciones",
		{
			description:
				"Notificaciones del usuario dentro de la app, las más recientes primero.",
			inputSchema: {
				soloNoLeidas: z.boolean().optional(),
				pagina: paginacion.pagina,
				limite: z.number().int().min(1).max(50).default(20),
			},
			annotations: { readOnlyHint: true },
		},
		({ soloNoLeidas, ...args }) =>
			resultado(() =>
				api(
					"GET",
					`/api/notificaciones?${consulta({
						...args,
						soloNoLeidas: soloNoLeidas ? "true" : undefined,
					})}`,
				),
			),
	);

	servidor.registerTool(
		"marcar_notificaciones_leidas",
		{
			description: "Marca como leída una notificación o, sin id, todas.",
			inputSchema: { id: id.optional() },
			annotations: { idempotentHint: true },
		},
		({ id }) =>
			resultado(() =>
				id
					? api("PUT", `/api/notificaciones/${id}/leer`)
					: api("POST", "/api/notificaciones/leer-todas"),
			),
	);

	servidor.registerTool(
		"crear_proyecto",
		{
			description:
				"Crea un proyecto en una organización. Necesita al menos un equipo o un integrante (ids de listar_equipos / listar_miembros).",
			inputSchema: {
				organizacionId: id,
				nombre: z.string().min(1).max(100),
				descripcion: z.string().max(500).optional(),
				color: color.optional(),
				fechaInicio: dia,
				fechaFin: dia,
				equipoIds: z.array(id).max(500).optional(),
				integranteIds: z.array(id).max(500).optional(),
			},
		},
		({ organizacionId, ...datos }) =>
			resultado(() =>
				api("POST", `/api/organizaciones/${organizacionId}/proyectos`, datos),
			),
	);

	servidor.registerTool(
		"crear_equipo",
		{
			description:
				"Crea un equipo en una organización con al menos 2 miembros (ids de listar_miembros).",
			inputSchema: {
				organizacionId: id,
				nombre: z.string().min(1).max(100),
				descripcion: z.string().max(500).optional(),
				color: z
					.string()
					.regex(/^#[0-9a-fA-F]{6}$/)
					.describe("#rrggbb"),
				miembroIds: z.array(id).min(2).max(500),
				liderId: id.optional(),
			},
		},
		({ organizacionId, ...datos }) =>
			resultado(() =>
				api("POST", `/api/organizaciones/${organizacionId}/equipos`, datos),
			),
	);

	servidor.registerTool(
		"crear_tag",
		{
			description:
				"Crea un tag personal o, con organizacionId, de la organización.",
			inputSchema: {
				organizacionId: id.optional(),
				nombre: z.string().min(1).max(64),
				color: color.optional(),
			},
		},
		({ organizacionId, ...datos }) =>
			resultado(() =>
				api(
					"POST",
					`${organizacionId ? `/api/organizaciones/${organizacionId}` : "/api"}/tags`,
					datos,
				),
			),
	);
}

const rutaTags = (organizacionId?: number) =>
	`${organizacionId ? `/api/organizaciones/${organizacionId}` : "/api"}/tags`;

/** Tarea o nota de un archivo adjunto: exactamente una. */
const destinoArchivo = {
	tareaId: id.optional().describe("Tarea destino (o notaId)"),
	notaId: id.optional().describe("Nota destino (o tareaId)"),
};

type Destino = { recurso: "tareas" | "notas"; id: number };

function destinoDe({
	tareaId,
	notaId,
}: {
	tareaId?: number;
	notaId?: number;
}): Destino {
	if ((tareaId === undefined) === (notaId === undefined)) {
		throw new Error("Indica tareaId o notaId (solo uno)");
	}
	return tareaId
		? { recurso: "tareas", id: tareaId }
		: { recurso: "notas", id: notaId as number };
}

/** La `url` de la API pide el Bearer: al usuario le sirve la tarea o nota en la web, donde se descarga. */
function enWeb(datos: unknown, { recurso, id }: Destino): unknown {
	const url = `${env.APP_URL}/${recurso}/${id}`;
	const enlazar = (a: unknown) => (esObjeto(a) ? { ...a, url } : a);
	return Array.isArray(datos) ? datos.map(enlazar) : enlazar(datos);
}

const adjuntosDe = async (api: Api, destino: Destino) =>
	enWeb(
		await api("GET", `/api/${destino.recurso}/${destino.id}/archivos`),
		destino,
	);

function registrarAdjuntos(servidor: McpServer, api: Api): void {
	servidor.registerTool(
		"subir_adjunto",
		{
			description:
				"Adjunta un archivo a una tarea o nota (tareaId o notaId). Tipos: texto (sql, txt, md, csv, tsv, json, log, xml, yaml), pdf, docx, xlsx, pptx, odt, ods, odp, doc, xls, ppt, zip, png, jpg, webp. Manda `texto` para archivos de texto o `contenidoBase64` para binarios; el contenido debe coincidir con la extensión del nombre. Solo para archivos pequeños (unos cientos de KB) cuyo contenido tengas: si es más grande o el usuario lo adjuntó en el chat (no recibes sus bytes), usa `enlace_para_adjuntar`.",
			inputSchema: {
				...destinoArchivo,
				nombre: z
					.string()
					.min(1)
					.max(255)
					.describe("Con extensión, p. ej. backup.sql"),
				texto: z
					.string()
					.optional()
					.describe("Contenido de un archivo de texto"),
				contenidoBase64: z
					.string()
					.optional()
					.describe("Contenido binario en base64"),
			},
		},
		({ nombre, texto, contenidoBase64, ...destino }) =>
			resultado(async () => {
				if ((texto === undefined) === (contenidoBase64 === undefined)) {
					throw new Error("Manda `texto` o `contenidoBase64` (solo uno)");
				}
				const datos =
					texto !== undefined
						? new TextEncoder().encode(texto)
						: Uint8Array.from(Buffer.from(contenidoBase64 ?? "", "base64"));
				const form = new FormData();
				form.append("archivo", new File([datos], nombre));
				const d = destinoDe(destino);
				return enWeb(
					await api("POST", `/api/${d.recurso}/${d.id}/archivos`, form),
					d,
				);
			}),
	);

	servidor.registerTool(
		"listar_adjuntos",
		{
			description:
				"Archivos adjuntos de una tarea o nota (tareaId o notaId): nombre, tipo, tamaño, autor, fecha y url de la tarea o nota en la web, desde donde se descargan.",
			inputSchema: destinoArchivo,
			annotations: { readOnlyHint: true },
		},
		(destino) => resultado(() => adjuntosDe(api, destinoDe(destino))),
	);

	servidor.registerTool(
		"enlace_para_adjuntar",
		{
			description:
				"Enlace a la tarea o nota (tareaId o notaId) en la web para que el usuario suba él mismo el archivo (arrastrar o elegir). Úsalo con archivos grandes o adjuntados en el chat, que no puedes mandar con `subir_adjunto`. Dale el enlace al usuario y, cuando diga que ya lo subió, compruébalo con `listar_adjuntos`.",
			inputSchema: destinoArchivo,
			annotations: { readOnlyHint: true },
		},
		(destino) =>
			resultado(async () => {
				const d = destinoDe(destino);
				// Comprueba que existe y que el usuario la ve antes de darle el enlace.
				await api("GET", `/api/${d.recurso}/${d.id}/archivos`);
				return {
					url: `${env.APP_URL}/${d.recurso}/${d.id}`,
					maxMb: env.ADJUNTO_MAX_MB,
					instrucciones: `Abre el enlace con tu sesión iniciada y suelta el archivo en «Archivos adjuntos» (máximo ${env.ADJUNTO_MAX_MB} MB).`,
				};
			}),
	);
}

function registrarExtras(servidor: McpServer, api: Api): void {
	servidor.registerTool(
		"listar_tareas_por_fechas",
		{
			description:
				"Tareas visibles con inicio o vencimiento entre dos días (ambos incluidos), como el calendario.",
			inputSchema: {
				desde: z.iso.date().describe("AAAA-MM-DD"),
				hasta: z.iso.date().describe("AAAA-MM-DD"),
			},
			annotations: { readOnlyHint: true },
		},
		(args) =>
			resultado(() => api("GET", `/api/tareas/calendario?${consulta(args)}`)),
	);

	servidor.registerTool(
		"marcar_subtarea",
		{
			description:
				"Marca o desmarca una subtarea (ids de obtener_tarea) sin tocar las demás.",
			inputSchema: { id, subtareaId: id, completada: z.boolean() },
			annotations: { idempotentHint: true },
		},
		({ id, subtareaId, completada }) =>
			resultado(async () => {
				const tarea = (await api("GET", `/api/tareas/${id}`)) as {
					subtareas: { id: number; titulo: string; completada: boolean }[];
				};
				if (!tarea.subtareas.some((s) => s.id === subtareaId)) {
					throw new Error(`La tarea ${id} no tiene la subtarea ${subtareaId}`);
				}
				return api("PUT", `/api/tareas/${id}`, {
					subtareas: tarea.subtareas.map((s) =>
						s.id === subtareaId ? { ...s, completada } : s,
					),
				});
			}),
	);

	servidor.registerTool(
		"actualizar_tag",
		{
			description:
				"Cambia el nombre o el color de un tag personal o, con organizacionId, de la organización.",
			inputSchema: {
				id,
				organizacionId: id.optional(),
				nombre: z.string().min(1).max(64).optional(),
				color: color.optional(),
			},
			annotations: { idempotentHint: true },
		},
		({ id, organizacionId, ...cambios }) =>
			resultado(() => api("PUT", `${rutaTags(organizacionId)}/${id}`, cambios)),
	);

	servidor.registerTool(
		"eliminar_tag",
		{
			description:
				"Elimina un tag personal o, con organizacionId, de la organización; se quita de sus tareas y notas.",
			inputSchema: { id, organizacionId: id.optional() },
			annotations: { destructiveHint: true },
		},
		({ id, organizacionId }) =>
			resultado(() => api("DELETE", `${rutaTags(organizacionId)}/${id}`)),
	);

	servidor.registerTool(
		"actualizar_proyecto",
		{
			description:
				"Cambia las propiedades indicadas de un proyecto; las omitidas no se tocan. equipoIds e integranteIds reemplazan la lista.",
			inputSchema: {
				organizacionId: id,
				id,
				nombre: z.string().min(1).max(100).optional(),
				descripcion: z.string().max(500).optional(),
				estado: z.enum(["activo", "en_pausa", "terminado"]).optional(),
				color: color.optional(),
				fechaInicio: dia,
				fechaFin: dia,
				equipoIds: z.array(id).max(500).optional(),
				integranteIds: z.array(id).max(500).optional(),
			},
			annotations: { idempotentHint: true },
		},
		({ organizacionId, id, ...cambios }) =>
			resultado(() =>
				api(
					"PUT",
					`/api/organizaciones/${organizacionId}/proyectos/${id}`,
					cambios,
				),
			),
	);
}

function registrarRecordatorios(servidor: McpServer, api: Api): void {
	const camposRecordatorio = {
		descripcion: z.string().max(5_000).optional(),
		paraTodos: z
			.boolean()
			.optional()
			.describe(
				"Solo en organización: true avisa a todos los miembros; false usa destinatarioIds",
			),
		destinatarioIds: z
			.array(id)
			.max(200)
			.optional()
			.describe("Ids de miembros de listar_miembros cuando paraTodos=false"),
		zonaHoraria: z
			.string()
			.min(1)
			.max(64)
			.optional()
			.describe("Zona IANA, p. ej. America/Mexico_City"),
		fechaInicio: z.iso.date().describe("AAAA-MM-DD"),
		horaLocal: z
			.string()
			.regex(/^([01]\d|2[0-3]):[0-5]\d$/)
			.describe("HH:mm en 24h"),
		tipoRepeticion: z.enum(TIPOS_REPETICION).optional(),
		intervalo: z.number().int().min(1).max(365).optional(),
		diasSemana: z
			.array(z.number().int().min(1).max(7))
			.max(7)
			.optional()
			.describe("1=lunes .. 7=domingo para tipoRepeticion=semanal"),
		fechaFin: z.iso.date().nullable().optional(),
		maxRepeticiones: z.number().int().min(1).max(10_000).nullable().optional(),
	};

	servidor.registerTool(
		"listar_recordatorios",
		{
			description:
				"Lista los recordatorios visibles para el usuario (personales y de organización), con filtros opcionales de ámbito, organización y estado.",
			inputSchema: {
				...paginacion,
				ambito: z.enum(["personal", "organizacion"]).optional(),
				organizacionId: id.optional(),
				estado: z.enum(ESTADOS_RECORDATORIO).optional(),
			},
			annotations: { readOnlyHint: true },
		},
		(args) =>
			resultado(() => api("GET", `/api/recordatorios?${consulta(args)}`)),
	);

	servidor.registerTool(
		"crear_recordatorio",
		{
			description:
				"Crea un recordatorio independiente (personal si no se pasa organizacionId, o de organización para toda la organización o miembros concretos).",
			inputSchema: {
				titulo: z.string().min(1).max(255),
				organizacionId: id.nullable().optional(),
				...camposRecordatorio,
			},
		},
		(args) => resultado(() => api("POST", "/api/recordatorios", args)),
	);

	servidor.registerTool(
		"actualizar_recordatorio",
		{
			description:
				"Edita un recordatorio existente (en organización solo puede el creador o un administrador).",
			inputSchema: {
				id,
				titulo: z.string().min(1).max(255).optional(),
				...camposRecordatorio,
				fechaInicio: camposRecordatorio.fechaInicio.optional(),
				horaLocal: camposRecordatorio.horaLocal.optional(),
			},
			annotations: { idempotentHint: true },
		},
		({ id, ...cambios }) =>
			resultado(() => api("PUT", `/api/recordatorios/${id}`, cambios)),
	);

	servidor.registerTool(
		"pausar_recordatorio",
		{
			description:
				"Pausa un recordatorio activo para que deje de enviar avisos hasta reactivarlo.",
			inputSchema: { id },
			annotations: { idempotentHint: true },
		},
		({ id }) => resultado(() => api("POST", `/api/recordatorios/${id}/pausar`)),
	);

	servidor.registerTool(
		"activar_recordatorio",
		{
			description:
				"Reactiva un recordatorio pausado o terminado (calcula su siguiente ocurrencia futura).",
			inputSchema: { id },
			annotations: { idempotentHint: true },
		},
		({ id }) =>
			resultado(() => api("POST", `/api/recordatorios/${id}/activar`)),
	);

	servidor.registerTool(
		"eliminar_recordatorio",
		{
			description:
				"Envía un recordatorio a la papelera (en organización solo el creador o un administrador).",
			inputSchema: { id },
			annotations: { destructiveHint: true },
		},
		({ id }) => resultado(() => api("DELETE", `/api/recordatorios/${id}`)),
	);
}

const pedir = (text: string) => ({
	messages: [
		{ role: "user" as const, content: { type: "text" as const, text } },
	],
});

/** Plantillas de conversación: solo dicen qué herramientas usar, los datos los traen ellas. */
function registrarPrompts(servidor: McpServer): void {
	servidor.registerPrompt(
		"resumen_del_dia",
		{
			title: "Resumen del día",
			description: "Qué tengo hoy: vencidas, para hoy, en progreso y avisos.",
		},
		() =>
			pedir(
				"Hazme un resumen de mi día en Cosmoflow. Usa listar_pendientes y listar_notificaciones (solo no leídas). Agrupa en: vencidas, vencen hoy, en progreso y avisos sin leer. Sé breve y termina con las 3 cosas que harías primero.",
			),
	);

	servidor.registerPrompt(
		"planear_semana",
		{
			title: "Planear la semana",
			description:
				"Reparte las tareas pendientes en los próximos 7 días y propone fechas.",
		},
		() =>
			pedir(
				"Ayúdame a planear la semana. Usa listar_pendientes y listar_tareas_por_fechas desde hoy hasta dentro de 7 días. Propón qué hacer cada día según prioridad y vencimiento, señala lo que no cabe y pregúntame antes de cambiar fechas con actualizar_tarea.",
			),
	);

	servidor.registerPrompt(
		"standup_equipo",
		{
			title: "Standup del equipo",
			description:
				"Qué hizo, qué hará y qué bloquea a cada miembro de un equipo.",
			argsSchema: z.object({
				equipo: z.string().describe("Nombre o id del equipo"),
			}),
		},
		({ equipo }) =>
			pedir(
				`Prepara el standup del equipo «${equipo}» de Cosmoflow. Si no es un id, búscalo con listar_organizaciones y listar_equipos. Luego usa listar_tareas con su equipoId (completadas, en progreso y pendientes) y agrupa por responsable: qué terminó, en qué está y qué tiene bloqueado o vencido.`,
			),
	);
}

/** Tareas y notas por URI, para clientes que adjuntan recursos a la conversación. */
function registrarRecursos(servidor: McpServer, api: Api): void {
	for (const [que, recurso] of [
		["tarea", "tareas"],
		["nota", "notas"],
	] as const) {
		servidor.registerResource(
			que,
			new ResourceTemplate(`cosmoflow://${que}/{id}`, { list: undefined }),
			{
				title: que === "tarea" ? "Tarea" : "Nota",
				description: `Una ${que} de Cosmoflow por id, con su contenido completo.`,
				mimeType: "application/json",
			},
			async (uri, { id }) => ({
				contents: [
					{
						uri: uri.href,
						mimeType: "application/json",
						text: JSON.stringify(
							await api("GET", `/api/${recurso}/${Number(id)}`),
							null,
							2,
						),
					},
				],
			}),
		);
	}
}

/** `_meta` de una tool con vista (MCP Apps); la clave plana es la antigua, aún leída por algunos hosts. */
const conVista = (vista: Vista) => ({
	ui: { resourceUri: uriVista(vista) },
	"ui/resourceUri": uriVista(vista),
});

type Registro = Record<string, unknown>;
type ConNombre = { id: number; nombre: string };
type Miembro = { usuarioId: number; nombre: string };

/** Las listas de la API llegan como array o como página (`{ datos }`). */
function lista<T>(valor: unknown): T[] {
	if (Array.isArray(valor)) return valor;
	if (esObjeto(valor) && Array.isArray(valor.datos)) return valor.datos as T[];
	return [];
}

/**
 * La tarea o nota con lo que la vista enseña en claro: dónde está, quiénes son sus
 * responsables, sus tags y su enlace en la web. Lo accesorio que falle se omite.
 */
async function conDetalles(api: Api, recurso: "tareas" | "notas", id: number) {
	const item = (await api("GET", `/api/${recurso}/${id}`)) as Registro;
	const org = item.organizacionId as number | null;
	const leer = (ruta: string | false) =>
		ruta ? api("GET", ruta).catch(() => null) : Promise.resolve(null);
	const base = `/api/organizaciones/${org}`;
	const [organizacion, equipos, proyectos, miembros, tags] = await Promise.all([
		leer(org !== null && base),
		leer(org !== null && !!item.equipoId && `${base}/equipos`),
		leer(org !== null && !!item.proyectoId && `${base}/proyectos`),
		leer(org !== null && recurso === "tareas" && `${base}/miembros`),
		leer(
			(item.tagIds as number[]).length > 0 &&
				`${org === null ? "/api" : base}/tags?limite=100`,
		),
	]);
	const nombre = (valores: unknown, buscado: unknown) =>
		lista<ConNombre>(valores).find((v) => v.id === buscado)?.nombre;
	const persona = (usuarioId: number) =>
		lista<Miembro>(miembros).find((m) => m.usuarioId === usuarioId)?.nombre ??
		`#${usuarioId}`;
	const asignadoPor = (item.asignadoPor ?? {}) as Record<string, number>;
	const lugar =
		org === null
			? ["Personal"]
			: [
					(esObjeto(organizacion) && String(organizacion.nombre)) ||
						"Organización",
					nombre(equipos, item.equipoId),
					nombre(proyectos, item.proyectoId),
				].filter(Boolean);
	return {
		...item,
		detalles: {
			lugar,
			responsables: ((item.responsableIds ?? []) as number[]).map((r) => ({
				nombre: persona(r),
				asignadoPor: asignadoPor[r] ? persona(asignadoPor[r]) : undefined,
			})),
			tags: lista<ConNombre>(tags)
				.filter((t) => (item.tagIds as number[]).includes(t.id))
				.map((t) => t.nombre),
			url: `${env.APP_URL}/${recurso}/${id}`,
		},
	};
}

/**
 * MCP Apps: tools que el cliente pinta con una vista interactiva. Sin soporte de la
 * extensión devuelven el JSON como cualquier otra, así que se registran siempre.
 */
function registrarVistas(servidor: McpServer, api: Api): void {
	for (const vista of VISTAS) {
		servidor.registerResource(
			`vista_${vista}`,
			uriVista(vista),
			{
				title: `Vista de ${vista}`,
				mimeType: MIME_VISTA,
				_meta: { ui: { prefersBorder: true } },
			},
			async (uri) => ({
				contents: [
					{
						uri: uri.href,
						mimeType: MIME_VISTA,
						text: vistaHtml(vista),
						_meta: { ui: { prefersBorder: true } },
					},
				],
			}),
		);
	}

	servidor.registerTool(
		"mostrar_pendientes",
		{
			description:
				"Muestra al usuario sus tareas pendientes y en progreso como lista interactiva (de 10 en 10, por vencimiento): puede completarlas, paginar y abrir el detalle de cada una. Si el cliente no admite vistas, devuelve la página. Para solo leerlas usa listar_pendientes.",
			inputSchema: { pagina: paginacion.pagina },
			annotations: { readOnlyHint: true },
			_meta: conVista("pendientes"),
		},
		({ pagina }) =>
			resultado(() =>
				api(
					"GET",
					`/api/tareas/pendientes?${consulta({ pagina, limite: 10 })}`,
				),
			),
	);

	servidor.registerTool(
		"mostrar_tarea",
		{
			description:
				"Muestra una tarea al usuario como ficha interactiva: dónde está, responsables, fechas, tags, descripción y checklist (puede cambiar el estado y marcar subtareas). Si el cliente no admite vistas, devuelve sus datos con esos detalles. Para solo leerla usa obtener_tarea.",
			inputSchema: { id },
			annotations: { readOnlyHint: true },
			_meta: conVista("tarea"),
		},
		({ id }) => resultado(() => conDetalles(api, "tareas", id)),
	);

	servidor.registerTool(
		"mostrar_nota",
		{
			description:
				"Muestra una nota al usuario como ficha: dónde está, tags, cuándo se creó y editó, y su contenido. Si el cliente no admite vistas, devuelve sus datos con esos detalles. Para solo leerla usa obtener_nota.",
			inputSchema: { id },
			annotations: { readOnlyHint: true },
			_meta: conVista("nota"),
		},
		({ id }) => resultado(() => conDetalles(api, "notas", id)),
	);
}
