import { env } from "@/core/config/env";
import { MIME_VISTA, uriVista, VISTAS, type Vista, vistaHtml } from "../vistas";
import {
	type Api,
	consulta,
	esObjeto,
	id,
	lista,
	paginacion,
	type Registrador,
	resultado,
} from "./comun";

/** `_meta` de una tool con vista (MCP Apps); la clave plana es la antigua, aún leída por algunos hosts. */
const conVista = (vista: Vista) => ({
	ui: { resourceUri: uriVista(vista) },
	"ui/resourceUri": uriVista(vista),
});

type Registro = Record<string, unknown>;
type ConNombre = { id: number; nombre: string };
type Miembro = { usuarioId: number; nombre: string };

/**
 * Resuelve metadatos legibles de una tarea o nota ya leída (lugar, responsables, tags y URL).
 * Lo accesorio que falle se omite para no romper la ficha.
 */
export async function detallesDe(
	api: Api,
	recurso: "tareas" | "notas",
	item: Registro,
	itemId: number,
) {
	const org = (item.organizacionId ?? null) as number | null;
	const leer = (ruta: string | false) =>
		ruta ? api("GET", ruta).catch(() => null) : Promise.resolve(null);
	const base = `/api/organizaciones/${org}`;
	const tagIds = Array.isArray(item.tagIds) ? (item.tagIds as number[]) : [];
	const [organizacion, equipos, proyectos, miembros, tags] = await Promise.all([
		leer(org !== null && base),
		leer(org !== null && !!item.equipoId && `${base}/equipos`),
		leer(org !== null && !!item.proyectoId && `${base}/proyectos`),
		leer(org !== null && recurso === "tareas" && `${base}/miembros`),
		leer(
			tagIds.length > 0 && `${org === null ? "/api" : base}/tags?limite=100`,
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
		lugar,
		responsables: ((item.responsableIds ?? []) as number[]).map((r) => ({
			nombre: persona(r),
			asignadoPor: asignadoPor[r] ? persona(asignadoPor[r]) : undefined,
		})),
		tags: lista<ConNombre>(tags)
			.filter((t) => tagIds.includes(t.id))
			.map((t) => t.nombre),
		url: `${env.APP_URL}/${recurso}/${itemId}`,
	};
}

async function conDetalles(
	api: Api,
	recurso: "tareas" | "notas",
	itemId: number,
) {
	const item = (await api("GET", `/api/${recurso}/${itemId}`)) as Registro;
	return {
		...item,
		detalles: await detallesDe(api, recurso, item, itemId),
	};
}

/**
 * MCP Apps: tools que el cliente pinta con una vista interactiva. Sin soporte de la
 * extensión devuelven el JSON como cualquier otra, así que se registran según alcances.
 */
export function registrarVistas(reg: Registrador): void {
	const { servidor, api } = reg;

	for (const vista of VISTAS) {
		const requiere =
			vista === "nota"
				? ([["GET", "/api/notas/1"]] as const)
				: ([["GET", "/api/tareas/1"]] as const);
		if (!reg.puede({ rutas: requiere })) continue;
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

	reg.tool(
		"mostrar_pendientes",
		{
			description:
				"Muestra al usuario sus tareas pendientes y en progreso como lista interactiva (de 10 en 10, por vencimiento): puede completarlas, paginar y abrir el detalle de cada una. Si el cliente no admite vistas, devuelve la página. Para solo leerlas usa listar_pendientes.",
			inputSchema: { pagina: paginacion.pagina },
			annotations: { readOnlyHint: true },
			_meta: conVista("pendientes"),
		},
		{ rutas: [["GET", "/api/tareas/pendientes"]] },
		({ pagina }) =>
			resultado(() =>
				api(
					"GET",
					`/api/tareas/pendientes?${consulta({ pagina, limite: 10 })}`,
				),
			),
	);

	reg.tool(
		"mostrar_tarea",
		{
			description:
				"Muestra una tarea al usuario como ficha interactiva: dónde está, responsables, fechas, tags, descripción y checklist (puede cambiar el estado y marcar subtareas). Si el cliente no admite vistas, devuelve sus datos con esos detalles. Para solo leerla usa obtener_tarea.",
			inputSchema: { id },
			annotations: { readOnlyHint: true },
			_meta: conVista("tarea"),
		},
		{ rutas: [["GET", "/api/tareas/1"]] },
		({ id }) => resultado(() => conDetalles(api, "tareas", id)),
	);

	reg.tool(
		"mostrar_nota",
		{
			description:
				"Muestra una nota al usuario como ficha: dónde está, tags, cuándo se creó y editó, y su contenido. Si el cliente no admite vistas, devuelve sus datos con esos detalles. Para solo leerla usa obtener_nota.",
			inputSchema: { id },
			annotations: { readOnlyHint: true },
			_meta: conVista("nota"),
		},
		{ rutas: [["GET", "/api/notas/1"]] },
		({ id }) => resultado(() => conDetalles(api, "notas", id)),
	);
}
