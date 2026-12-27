import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";
import { TagsAjenosError } from "../../domain/error/TagsAjenosError";
import { TareaInvalidaError } from "../../domain/error/TareaInvalidaError";
import type { TareaRepository } from "../../domain/repository/TareaRepository";
import { type DatosTarea, resuelta, type Tarea } from "../../domain/Tarea";
import type { ContextoTarea } from "../services/ContextosTarea";

/**
 * Tags del dueño (personal) o de la organización (compartida), RN-60; responsables
 * entre los miembros de la organización, equipo o proyecto (RN-23).
 */
export async function validarTarea(
	repo: TareaRepository,
	tarea: Tarea,
	contexto: ContextoTarea | null,
	/** Sus datos antes de editarla; sin ellos, es nueva. */
	antes?: DatosTarea,
): Promise<void> {
	const { tagIds } = tarea.getDatos();
	const dueno = contexto
		? { organizacionId: contexto.organizacionId }
		: { usuarioId: tarea.getUsuarioId() };
	if (tagIds.length > 0 && !(await repo.sonTagsDe(dueno, tagIds))) {
		throw new TagsAjenosError();
	}
	if (
		tarea.getResponsableIds().some((id) => !contexto?.miembroIds.includes(id))
	) {
		throw new TareaInvalidaError(
			"Los responsables deben ser miembros del destino de la tarea",
		);
	}
	const { revisorId } = tarea.getDatos();
	if (
		revisorId !== null &&
		(!tarea.tieneRevision() || !contexto?.miembroIds.includes(revisorId))
	) {
		throw new TareaInvalidaError(
			"El revisor debe ser miembro del equipo o proyecto de la tarea",
		);
	}
	await validarDependencias(repo, tarea, antes);
}

/** Tope de tareas que se recorren buscando ciclos. */
const MAX_RECORRIDO = 500;

/**
 * Las nuevas dependencias deben ser del mismo sitio y sin ciclos. Solo se empieza o
 * completa con todas resueltas (las de la papelera ya no bloquean).
 */
async function validarDependencias(
	repo: TareaRepository,
	tarea: Tarea,
	antes?: DatosTarea,
): Promise<void> {
	const { dependeDeIds, estado } = tarea.getDatos();
	const id = antes ? tarea.getId() : null;
	if (id !== null && dependeDeIds.includes(id)) {
		throw new TareaInvalidaError("Una tarea no puede depender de sí misma");
	}
	const nuevas = dependeDeIds.filter((d) => !antes?.dependeDeIds.includes(d));
	const empieza =
		estado !== antes?.estado &&
		(estado === "en_progreso" || estado === "completada");
	if (nuevas.length === 0 && !empieza) return;

	const dependencias = await Promise.all(
		dependeDeIds.map((d) => repo.buscarPorId(d)),
	);
	const ajena = dependeDeIds.some((d, i) => {
		const dependencia = dependencias[i];
		return (
			nuevas.includes(d) && (!dependencia || !tarea.mismoSitioQue(dependencia))
		);
	});
	if (ajena) {
		throw new TareaInvalidaError(
			"Solo puede depender de tareas del mismo sitio",
		);
	}
	if (id !== null && nuevas.length > 0) {
		await rechazarCiclo(repo, tarea, nuevas);
	}
	const pendientes = dependencias.filter(
		(d): d is Tarea => !!d && !resuelta(d.getDatos().estado),
	);
	const [primera] = pendientes;
	if (empieza && primera) {
		const resto = pendientes.length - 1;
		throw new TareaInvalidaError(
			`Primero hay que completar «${primera.getDatos().titulo}»${resto > 0 ? ` y ${resto} más` : ""}`,
			{
				codigo: CODIGOS_ERROR.TAREA_BLOQUEADA,
				detalles: { dependenciaIds: pendientes.map((d) => d.getId()) },
			},
		);
	}
}

/** Recorre las dependencias desde las nuevas: si vuelve a la tarea, nombra el ciclo. */
async function rechazarCiclo(
	repo: TareaRepository,
	tarea: Tarea,
	nuevas: number[],
): Promise<void> {
	const origen = tarea.getId();
	// Cada visitada → la que la trajo al recorrido (para reconstruir el ciclo).
	const previa = new Map<number, number>(nuevas.map((d) => [d, origen]));
	const titulos = new Map<number, string>([[origen, tarea.getDatos().titulo]]);
	const cola = [...nuevas];
	while (cola.length > 0 && previa.size < MAX_RECORRIDO) {
		const actualId = cola.shift() as number;
		const actual = await repo.buscarPorId(actualId);
		if (!actual) continue;
		titulos.set(actualId, actual.getDatos().titulo);
		for (const siguiente of actual.getDatos().dependeDeIds) {
			if (siguiente === origen) {
				const ciclo = [origen];
				for (let n = actualId; n !== origen; n = previa.get(n) as number) {
					ciclo.splice(1, 0, n);
				}
				ciclo.push(origen);
				throw new TareaInvalidaError(
					`Dependencia circular: ${ciclo.map((n) => `«${titulos.get(n)}»`).join(" → ")}`,
					{
						codigo: CODIGOS_ERROR.DEPENDENCIA_CICLICA,
						detalles: { cicloIds: ciclo },
					},
				);
			}
			if (!previa.has(siguiente)) {
				previa.set(siguiente, actualId);
				cola.push(siguiente);
			}
		}
	}
}
