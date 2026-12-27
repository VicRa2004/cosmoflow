import { z } from "zod";
import {
	adjuntosDe,
	compactarTarea,
	consulta,
	esObjeto,
	id,
	lista,
	type Registrador,
	resultado,
} from "./comun";
import { detallesDe } from "./vistas";

type Registro = Record<string, unknown>;

export function registrarContexto(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"contexto_proyecto",
		{
			description:
				"Bootstrap completo de un proyecto en una sola llamada acotada: resumen del proyecto, miembros, tags de la organización, índice de notas (sin cuerpo), tareas activas compactas (sin cuerpo), estadísticas y último release.",
			inputSchema: {
				organizacionId: id,
				proyectoId: id,
				limiteTareas: z
					.number()
					.int()
					.min(1)
					.max(50)
					.default(30)
					.describe("Máximo de tareas compactas a incluir (1–50, defecto 30)"),
				limiteNotas: z
					.number()
					.int()
					.min(1)
					.max(100)
					.default(50)
					.describe(
						"Máximo de entradas en el índice de notas (1–100, defecto 50)",
					),
			},
			annotations: { readOnlyHint: true },
		},
		{
			rutas: [
				["GET", "/api/organizaciones/1/proyectos/1"],
				["GET", "/api/tareas"],
				["GET", "/api/notas/indice"],
			],
			soloInterno: true,
		},
		({ organizacionId, proyectoId, limiteTareas, limiteNotas }) =>
			resultado(async () => {
				const proyecto = await api(
					"GET",
					`/api/organizaciones/${organizacionId}/proyectos/${proyectoId}`,
				);
				const opcional = (ruta: string) => api("GET", ruta).catch(() => null);
				const [
					miembrosRaw,
					tagsRaw,
					notasRaw,
					tareasRaw,
					estadisticas,
					releasesRaw,
				] = await Promise.all([
					opcional(`/api/organizaciones/${organizacionId}/miembros`),
					opcional(`/api/organizaciones/${organizacionId}/tags?limite=100`),
					opcional(`/api/notas/indice?proyectoId=${proyectoId}`),
					opcional(
						`/api/tareas?${consulta({
							proyectoId,
							limite: limiteTareas,
							incluirContenido: "false",
						})}`,
					),
					opcional(`/api/tareas/estadisticas?proyectoId=${proyectoId}`),
					opcional(
						`/api/organizaciones/${organizacionId}/proyectos/${proyectoId}/releases`,
					),
				]);

				const miembros = lista<Registro>(miembrosRaw).map((m) => ({
					usuarioId: m.usuarioId,
					nombre: m.nombre,
				}));
				const tags = lista<Registro>(tagsRaw).map((t) => ({
					id: t.id,
					nombre: t.nombre,
					color: t.color ?? null,
				}));
				const todasNotas = lista<Registro>(notasRaw);
				const todasTareas = lista<Registro>(tareasRaw);
				const tareasActivas = todasTareas
					.filter((t) => t.estado !== "completada" && t.estado !== "cancelada")
					.map(compactarTarea);
				const releases = lista<Registro>(releasesRaw);
				const primero = releases[0];
				const ultimoRelease = primero
					? {
							id: primero.id,
							version: primero.version,
							titulo: primero.titulo,
							estado: primero.estado,
							publicadoEn: primero.publicadoEn ?? null,
							artefactos: Array.isArray(primero.artefactos)
								? primero.artefactos.length
								: 0,
						}
					: null;

				return {
					proyecto,
					estadisticas,
					ultimoRelease,
					miembros,
					tags,
					tareasActivas,
					totalTareasProyecto: esObjeto(tareasRaw)
						? (tareasRaw.totalElementos ?? todasTareas.length)
						: todasTareas.length,
					notasIndice: todasNotas.slice(0, limiteNotas),
					totalNotas: todasNotas.length,
				};
			}),
	);

	reg.tool(
		"contexto_tarea",
		{
			description:
				"Bootstrap completo de una tarea en una sola llamada acotada: tarea completa (descripción, dependencias, checklist), detalles resueltos (lugar, responsables, tags, URL), archivos adjuntos, últimos comentarios y actividad reciente.",
			inputSchema: {
				id,
				limiteComentarios: z
					.number()
					.int()
					.min(1)
					.max(50)
					.default(20)
					.describe(
						"Máximo de comentarios recientes a incluir (1–50, defecto 20)",
					),
				incluirActividad: z
					.boolean()
					.default(true)
					.describe("Incluye hasta 15 eventos recientes de actividad"),
			},
			annotations: { readOnlyHint: true },
		},
		{ rutas: [["GET", "/api/tareas/1"]] },
		({ id, limiteComentarios, incluirActividad }) =>
			resultado(async () => {
				const tarea = (await api("GET", `/api/tareas/${id}`)) as Registro;
				const [detalles, adjuntos, comentariosPagina, actividad] =
					await Promise.all([
						detallesDe(api, "tareas", tarea, id),
						adjuntosDe(api, { recurso: "tareas", id }).catch(() => []),
						api(
							"GET",
							`/api/tareas/${id}/comentarios?${consulta({ limite: limiteComentarios })}`,
						).catch(() => null),
						incluirActividad
							? api("GET", `/api/tareas/${id}/actividad?limite=15`).catch(
									() => null,
								)
							: Promise.resolve(null),
					]);

				let comentarios = lista<Registro>(comentariosPagina);
				const totalComentarios = esObjeto(comentariosPagina)
					? Number(comentariosPagina.totalElementos ?? comentarios.length)
					: comentarios.length;
				const totalPaginas = esObjeto(comentariosPagina)
					? Number(comentariosPagina.totalPaginas ?? 1)
					: 1;
				if (totalPaginas > 1) {
					const ultima = await api(
						"GET",
						`/api/tareas/${id}/comentarios?${consulta({
							pagina: totalPaginas,
							limite: limiteComentarios,
						})}`,
					).catch(() => null);
					if (ultima) comentarios = lista<Registro>(ultima);
				}

				return {
					tarea,
					detalles,
					adjuntos,
					comentarios,
					totalComentarios,
					...(incluirActividad && { actividad }),
				};
			}),
	);
}
