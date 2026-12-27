import { z } from "zod";
import { ESTADOS_PROYECTO } from "@/modules/proyecto";
import {
	color,
	consulta,
	dia,
	id,
	paginacion,
	type Registrador,
	resultado,
	rutaTags,
} from "./comun";

export function registrarOrganizaciones(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"listar_organizaciones",
		{
			description: "Organizaciones de las que el usuario es miembro interno.",
			inputSchema: paginacion,
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/organizaciones"]], soloInterno: true },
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
		reg.tool(
			nombre,
			{
				description: `${que} de una organización.`,
				inputSchema: { organizacionId: id },
				annotations: { readOnlyHint: true },
			},
			{
				rutas: [["GET", `/api/organizaciones/1/${ruta}`]],
				soloInterno: true,
			},
			({ organizacionId }) =>
				resultado(() =>
					api("GET", `/api/organizaciones/${organizacionId}/${ruta}`),
				),
		);
	}

	reg.tool(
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
		{ rutas: [["POST", "/api/organizaciones/1/proyectos"]], soloInterno: true },
		({ organizacionId, ...datos }) =>
			resultado(() =>
				api("POST", `/api/organizaciones/${organizacionId}/proyectos`, datos),
			),
	);

	reg.tool(
		"actualizar_proyecto",
		{
			description:
				"Cambia las propiedades indicadas de un proyecto; las omitidas no se tocan. equipoIds e integranteIds reemplazan la lista.",
			inputSchema: {
				organizacionId: id,
				id,
				nombre: z.string().min(1).max(100).optional(),
				descripcion: z.string().max(500).optional(),
				estado: z.enum(ESTADOS_PROYECTO).optional(),
				color: color.optional(),
				fechaInicio: dia,
				fechaFin: dia,
				equipoIds: z.array(id).max(500).optional(),
				integranteIds: z.array(id).max(500).optional(),
			},
			annotations: { idempotentHint: true },
		},
		{
			rutas: [["PUT", "/api/organizaciones/1/proyectos/1"]],
			soloInterno: true,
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

	reg.tool(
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
		{ rutas: [["POST", "/api/organizaciones/1/equipos"]], soloInterno: true },
		({ organizacionId, ...datos }) =>
			resultado(() =>
				api("POST", `/api/organizaciones/${organizacionId}/equipos`, datos),
			),
	);

	reg.tool(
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
		{ rutas: [["GET", "/api/tags"]] },
		({ organizacionId, ...args }) =>
			resultado(() =>
				api("GET", `${rutaTags(organizacionId)}?${consulta(args)}`),
			),
	);

	reg.tool(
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
		{ rutas: [["POST", "/api/tags"]] },
		({ organizacionId, ...datos }) =>
			resultado(() => api("POST", rutaTags(organizacionId), datos)),
	);

	reg.tool(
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
		{ rutas: [["PUT", "/api/tags/1"]] },
		({ id, organizacionId, ...cambios }) =>
			resultado(() => api("PUT", `${rutaTags(organizacionId)}/${id}`, cambios)),
	);

	reg.tool(
		"eliminar_tag",
		{
			description:
				"Elimina un tag personal o, con organizacionId, de la organización; se quita de sus tareas y notas.",
			inputSchema: { id, organizacionId: id.optional() },
			annotations: { destructiveHint: true },
		},
		{ rutas: [["DELETE", "/api/tags/1"]] },
		({ id, organizacionId }) =>
			resultado(() => api("DELETE", `${rutaTags(organizacionId)}/${id}`)),
	);

	reg.tool(
		"listar_plantillas",
		{
			description:
				"Plantillas de tareas personales o, con organizacionId, las de la organización. Para crear una tarea desde una, pasa sus campos a crear_tarea (cada subtarea como { titulo }).",
			inputSchema: { organizacionId: id.optional() },
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/plantillas"]] },
		({ organizacionId }) =>
			resultado(() =>
				api(
					"GET",
					`${organizacionId ? `/api/organizaciones/${organizacionId}` : "/api"}/plantillas`,
				),
			),
	);
}
