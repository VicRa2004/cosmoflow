import type { Mark } from "@milkdown/kit/prose/model";
import { type EditorState, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

export type TipoBloqueMenu =
	| "parrafo"
	| "h1"
	| "h2"
	| "h3"
	| "bullet"
	| "ordered"
	| "task"
	| "cita"
	| "codigo";

export interface EnlaceEnCursor {
	href: string;
	mark: Mark;
	from: number;
	to: number;
	esWikilink: boolean;
}

export interface ContextoMenuEditor {
	haySeleccion: boolean;
	marcas: {
		negrita: boolean;
		cursiva: boolean;
		tachado: boolean;
		codigo: boolean;
	};
	enlace: EnlaceEnCursor | null;
	bloque: TipoBloqueMenu | "otro";
	enLista: boolean;
	puedeAnidarLista: boolean;
	enTabla: boolean;
	puedeMoverArriba: boolean;
	puedeMoverAbajo: boolean;
}

/** Rango del enlace bajo el cursor (o en la selección). */
export function enlaceEnSeleccion(state: EditorState): EnlaceEnCursor | null {
	const linkType = state.schema.marks.link;
	if (!linkType) return null;
	const { $from } = state.selection;
	const mark =
		$from.marks().find((m) => m.type === linkType) ??
		$from.nodeAfter?.marks.find((m) => m.type === linkType) ??
		$from.nodeBefore?.marks.find((m) => m.type === linkType);
	if (!mark) return null;
	const parentStart = $from.start();
	let from = $from.pos;
	let to = $from.pos;
	const parent = $from.parent;
	let offset = 0;
	for (let i = 0; i < parent.childCount; i++) {
		const child = parent.child(i);
		const inicio = parentStart + offset;
		const fin = inicio + child.nodeSize;
		if (
			child.marks.some(
				(m) => m.type === linkType && m.attrs.href === mark.attrs.href,
			) &&
			fin >= $from.pos &&
			inicio <= $from.pos
		) {
			from = Math.min(from, inicio);
			to = Math.max(to, fin);
		}
		offset += child.nodeSize;
	}
	const href = String(mark.attrs.href ?? "");
	return { href, mark, from, to, esWikilink: href.startsWith("wikilink:") };
}

function marcaActiva(state: EditorState, nombre: string): boolean {
	const tipo = state.schema.marks[nombre];
	if (!tipo) return false;
	const { from, $from, to, empty } = state.selection;
	if (empty) return Boolean(tipo.isInSet(state.storedMarks || $from.marks()));
	return state.doc.rangeHasMark(from, to, tipo);
}

/** Encuentra la profundidad del bloque sobre el que operan duplicar/mover/eliminar. */
export function profundidadBloqueOperable(state: EditorState): number {
	const { $from } = state.selection;
	const listItem = state.schema.nodes.list_item;
	for (let d = $from.depth; d >= 1; d--) {
		if (listItem && $from.node(d).type === listItem) return d;
	}
	return $from.depth >= 1 ? 1 : 0;
}

/** Inspecciona el estado del editor para adaptar las opciones del menú contextual. */
export function detectarContextoEditor(state: EditorState): ContextoMenuEditor {
	const { selection, schema } = state;
	const { $from } = selection;

	let enLista = false;
	let puedeAnidarLista = false;
	let enTabla = false;
	let listaTipo: "bullet" | "ordered" | "task" | null = null;
	let enCita = false;

	for (let d = $from.depth; d >= 1; d--) {
		const nodo = $from.node(d);
		const nombre = nodo.type.name;
		if (nombre === "table") enTabla = true;
		if (nombre === "blockquote") enCita = true;
		if (nombre === "list_item" && !enLista) {
			enLista = true;
			puedeAnidarLista = $from.index(d - 1) > 0;
			if (nodo.attrs.checked != null) listaTipo = "task";
		}
		if (!listaTipo && nombre === "bullet_list") listaTipo = "bullet";
		if (!listaTipo && nombre === "ordered_list") listaTipo = "ordered";
	}

	let bloque: TipoBloqueMenu | "otro" = "otro";
	const padre = $from.parent;
	if (listaTipo) bloque = listaTipo;
	else if (enCita) bloque = "cita";
	else if (padre.type === schema.nodes.paragraph) bloque = "parrafo";
	else if (padre.type === schema.nodes.heading) {
		const nivel = Number(padre.attrs.level);
		bloque =
			nivel === 1 ? "h1" : nivel === 2 ? "h2" : nivel === 3 ? "h3" : "otro";
	} else if (padre.type === schema.nodes.code_block) bloque = "codigo";

	const prof = profundidadBloqueOperable(state);
	const padreContenedor = prof > 0 ? $from.node(prof - 1) : null;
	const indiceEnPadre = prof > 0 ? $from.index(prof - 1) : -1;

	return {
		haySeleccion: !selection.empty,
		marcas: {
			negrita: marcaActiva(state, "strong"),
			cursiva: marcaActiva(state, "emphasis"),
			tachado: marcaActiva(state, "strike_through"),
			codigo: marcaActiva(state, "inlineCode"),
		},
		enlace: enlaceEnSeleccion(state),
		bloque,
		enLista,
		puedeAnidarLista,
		enTabla,
		puedeMoverArriba: prof > 0 && indiceEnPadre > 0,
		puedeMoverAbajo:
			prof > 0 &&
			padreContenedor !== null &&
			indiceEnPadre < padreContenedor.childCount - 1,
	};
}

/**
 * Si el clic derecho cae fuera de una selección activa, coloca el cursor en esa
 * posición para que las acciones de bloque actúen sobre el bloque clicado.
 */
export function posicionarEnClicDerecho(
	view: EditorView,
	x: number,
	y: number,
): void {
	const coords = view.posAtCoords({ left: x, top: y });
	if (!coords) return;
	const { selection, doc, tr } = view.state;
	if (
		!selection.empty &&
		coords.pos >= selection.from &&
		coords.pos <= selection.to
	) {
		return;
	}
	const destino = TextSelection.near(doc.resolve(coords.pos));
	view.dispatch(tr.setSelection(destino));
}
