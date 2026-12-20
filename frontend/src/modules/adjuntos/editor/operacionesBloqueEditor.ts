import { imageBlockSchema } from "@milkdown/kit/component/image-block";
import { linkTooltipAPI } from "@milkdown/kit/component/link-tooltip";
import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { createTable } from "@milkdown/kit/preset/gfm";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import { TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { toast } from "sonner";
import {
	type EnlaceEnCursor,
	profundidadBloqueOperable,
} from "./contextoMenuEditor";

export type TipoInsercionMenu =
	| "imagen"
	| "tabla"
	| "codigo"
	| "separador"
	| "listaTareas"
	| "wikilink"
	| "fecha"
	| "fechaHora";

function formatearFechaActual(conHora: boolean): string {
	const ahora = new Date();
	return new Intl.DateTimeFormat("es-MX", {
		day: "numeric",
		month: "short",
		year: "numeric",
		...(conHora ? { hour: "2-digit", minute: "2-digit" } : {}),
	}).format(ahora);
}

/** Inserta un bloque a nivel raíz (reemplazando si el párrafo actual está vacío). */
function insertarBloqueRaiz(
	view: EditorView,
	nodo: ProseNode,
	despuesParrafo = false,
): void {
	const { state } = view;
	const { $from } = state.selection;
	const parrafo = state.schema.nodes.paragraph;
	const enRaizVacia =
		$from.depth === 1 &&
		$from.parent.type === parrafo &&
		$from.parent.content.size === 0;
	const inicio = enRaizVacia ? $from.before(1) : $from.after(1);
	const fin = enRaizVacia ? $from.after(1) : $from.after(1);
	const nodos = despuesParrafo && parrafo ? [nodo, parrafo.create()] : [nodo];
	const tr = state.tr.replaceWith(inicio, fin, nodos);
	const posCursor = despuesParrafo
		? inicio + nodo.nodeSize + 1
		: Math.min(inicio + 1, tr.doc.content.size);
	tr.setSelection(TextSelection.near(tr.doc.resolve(posCursor)));
	view.dispatch(tr.scrollIntoView());
	view.focus();
}

/** Inserta un elemento o bloque nuevo sin perder lo ya escrito. */
export function insertarEnEditor(ctx: Ctx, tipo: TipoInsercionMenu): void {
	const view = ctx.get(editorViewCtx);
	const { state } = view;
	const { nodes } = state.schema;

	if (tipo === "fecha" || tipo === "fechaHora") {
		const texto = formatearFechaActual(tipo === "fechaHora");
		view.dispatch(state.tr.insertText(texto).scrollIntoView());
		view.focus();
		return;
	}
	if (tipo === "wikilink") {
		const { $from } = state.selection;
		const antes = $from.nodeBefore?.text ?? "";
		const prefijo = antes.length > 0 && !/\s$/.test(antes) ? " [[" : "[[";
		view.dispatch(state.tr.insertText(prefijo).scrollIntoView());
		view.focus();
		return;
	}
	if (tipo === "separador" && nodes.hr) {
		insertarBloqueRaiz(view, nodes.hr.create(), true);
		return;
	}
	if (tipo === "codigo" && nodes.code_block) {
		insertarBloqueRaiz(view, nodes.code_block.create());
		return;
	}
	if (tipo === "imagen") {
		const imgType = imageBlockSchema.type(ctx);
		insertarBloqueRaiz(view, imgType.create());
		return;
	}
	if (tipo === "tabla") {
		insertarBloqueRaiz(view, createTable(ctx, 3, 3));
		return;
	}
	if (
		tipo === "listaTareas" &&
		nodes.bullet_list &&
		nodes.list_item &&
		nodes.paragraph
	) {
		const item = nodes.list_item.create(
			{ checked: false },
			nodes.paragraph.create(),
		);
		insertarBloqueRaiz(view, nodes.bullet_list.create(null, item));
	}
}

/** Abre el editor de enlaces nativo de Crepe o quita el enlace bajo el cursor. */
export function gestionarEnlace(
	ctx: Ctx,
	accion: "editar" | "quitar",
	enlace: EnlaceEnCursor | null,
): void {
	const view = ctx.get(editorViewCtx);
	const api = ctx.get(linkTooltipAPI.key);
	if (accion === "quitar" && enlace) {
		api.removeLink(enlace.from, enlace.to);
		view.focus();
		return;
	}
	if (enlace) {
		api.editLink(enlace.mark, enlace.from, enlace.to);
		return;
	}
	const { from, to } = view.state.selection;
	if (from === to) {
		const tr = view.state.tr.insertText("enlace", from, to);
		view.dispatch(tr);
		api.addLink(from, from + 6);
		return;
	}
	api.addLink(from, to);
}

/** Duplica el bloque (o elemento de lista) actual justo debajo. */
export function duplicarBloque(view: EditorView): boolean {
	const { state } = view;
	const prof = profundidadBloqueOperable(state);
	if (prof === 0) return false;
	const { $from } = state.selection;
	const nodo = $from.node(prof);
	const despues = $from.after(prof);
	const copia = nodo.type.create(nodo.attrs, nodo.content, nodo.marks);
	const tr = state.tr.insert(despues, copia);
	const pos = Math.min(despues + 1, tr.doc.content.size);
	tr.setSelection(TextSelection.near(tr.doc.resolve(pos)));
	view.dispatch(tr.scrollIntoView());
	view.focus();
	return true;
}

/** Intercambia el bloque (o elemento de lista) actual con su hermano anterior o siguiente. */
export function moverBloque(
	view: EditorView,
	direccion: "arriba" | "abajo",
): boolean {
	const { state } = view;
	const prof = profundidadBloqueOperable(state);
	if (prof === 0) return false;
	const { $from } = state.selection;
	const padre = $from.node(prof - 1);
	const indice = $from.index(prof - 1);
	const destino = direccion === "arriba" ? indice - 1 : indice + 1;
	if (destino < 0 || destino >= padre.childCount) return false;

	const actual = padre.child(indice);
	const vecino = padre.child(destino);
	const inicioActual = $from.before(prof);
	const finActual = $from.after(prof);
	const offsetCursor = $from.pos - inicioActual;

	let tr = state.tr;
	let nuevoInicio: number;
	if (direccion === "arriba") {
		const inicioVecino = inicioActual - vecino.nodeSize;
		tr = tr.replaceWith(inicioVecino, finActual, [actual, vecino]);
		nuevoInicio = inicioVecino;
	} else {
		const finVecino = finActual + vecino.nodeSize;
		tr = tr.replaceWith(inicioActual, finVecino, [vecino, actual]);
		nuevoInicio = inicioActual + vecino.nodeSize;
	}
	const posCursor = Math.min(nuevoInicio + offsetCursor, tr.doc.content.size);
	tr.setSelection(TextSelection.near(tr.doc.resolve(posCursor)));
	view.dispatch(tr.scrollIntoView());
	view.focus();
	return true;
}

/** Elimina el bloque (o elemento de lista) actual; deja un párrafo vacío si era el único. */
export function eliminarBloque(view: EditorView): boolean {
	const { state } = view;
	const prof = profundidadBloqueOperable(state);
	if (prof === 0) return false;
	const { $from } = state.selection;
	const inicio = $from.before(prof);
	const fin = $from.after(prof);
	let tr = state.tr;
	if (
		prof === 1 &&
		state.doc.childCount === 1 &&
		state.schema.nodes.paragraph
	) {
		tr = tr.replaceWith(inicio, fin, state.schema.nodes.paragraph.create());
	} else {
		tr = tr.delete(inicio, fin);
	}
	const pos = Math.min(inicio, tr.doc.content.size);
	tr.setSelection(TextSelection.near(tr.doc.resolve(Math.max(0, pos))));
	view.dispatch(tr.scrollIntoView());
	view.focus();
	return true;
}

/** Operaciones de portapapeles desde el menú contextual. */
export async function accionPortapapeles(
	view: EditorView,
	accion: "copiar" | "cortar" | "pegar" | "pegarPlano",
): Promise<void> {
	const { state } = view;
	const { from, to, empty } = state.selection;
	if (accion === "copiar" || accion === "cortar") {
		if (empty) return;
		const texto = state.doc.textBetween(from, to, "\n");
		try {
			await navigator.clipboard.writeText(texto);
			if (accion === "cortar") {
				view.dispatch(state.tr.deleteSelection().scrollIntoView());
			}
		} catch {
			toast.error("No se pudo acceder al portapapeles");
		}
		view.focus();
		return;
	}
	try {
		const texto = await navigator.clipboard.readText();
		if (!texto) return;
		if (accion === "pegarPlano") {
			view.dispatch(state.tr.insertText(texto, from, to).scrollIntoView());
		} else {
			// Dispara un evento paste sintético si es posible; si no, inserta el texto.
			const lineas = texto.split(/\r?\n/);
			const parrafo = state.schema.nodes.paragraph;
			if (lineas.length > 1 && parrafo) {
				const nodos = lineas.map((l) =>
					parrafo.create(null, l ? state.schema.text(l) : null),
				);
				view.dispatch(state.tr.replaceWith(from, to, nodos).scrollIntoView());
			} else {
				view.dispatch(state.tr.insertText(texto, from, to).scrollIntoView());
			}
		}
	} catch {
		toast.error("El navegador bloqueó el pegado; usa Ctrl+V");
	}
	view.focus();
}
