import { commandsCtx, editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import {
	addColAfterCommand,
	addColBeforeCommand,
	addRowAfterCommand,
	addRowBeforeCommand,
} from "@milkdown/kit/preset/gfm";
import {
	lift,
	setBlockType,
	toggleMark,
	wrapIn,
} from "@milkdown/kit/prose/commands";
import {
	liftListItem,
	sinkListItem,
	wrapInList,
} from "@milkdown/kit/prose/schema-list";
import { deleteColumn, deleteRow } from "@milkdown/kit/prose/tables";
import type { EditorView } from "@milkdown/kit/prose/view";
import type { TipoBloqueMenu } from "./contextoMenuEditor";

export type FormatoTextoMenu =
	| "negrita"
	| "cursiva"
	| "tachado"
	| "codigo"
	| "limpiar";

export type AccionTablaMenu =
	| "filaArriba"
	| "filaAbajo"
	| "columnaIzquierda"
	| "columnaDerecha"
	| "eliminarFila"
	| "eliminarColumna";

/** Aplica o quita un formato inline al texto seleccionado (o al bloque si está vacío). */
export function aplicarFormatoTexto(
	view: EditorView,
	formato: FormatoTextoMenu,
): boolean {
	const { state } = view;
	const { marks } = state.schema;
	if (formato === "limpiar") {
		const { from, to, empty, $from } = state.selection;
		const tr = state.tr;
		if (empty) {
			tr.removeMark($from.start(), $from.end()).setStoredMarks([]);
		} else {
			tr.removeMark(from, to).setStoredMarks([]);
		}
		view.dispatch(tr.scrollIntoView());
		view.focus();
		return true;
	}
	const mapa: Record<Exclude<FormatoTextoMenu, "limpiar">, string> = {
		negrita: "strong",
		cursiva: "emphasis",
		tachado: "strike_through",
		codigo: "inlineCode",
	};
	const tipo = marks[mapa[formato]];
	if (!tipo) return false;
	const aplicado = toggleMark(tipo)(view.state, view.dispatch);
	view.focus();
	return aplicado;
}

function sacarDeListas(view: EditorView): void {
	const listItem = view.state.schema.nodes.list_item;
	if (!listItem) return;
	for (let intentos = 0; intentos < 10; intentos++) {
		const { $from } = view.state.selection;
		let dentro = false;
		for (let d = $from.depth; d >= 1; d--) {
			if ($from.node(d).type === listItem) {
				dentro = true;
				break;
			}
		}
		if (!dentro) break;
		if (!liftListItem(listItem)(view.state, view.dispatch)) break;
	}
}

function sacarDeCita(view: EditorView): void {
	const blockquote = view.state.schema.nodes.blockquote;
	if (!blockquote) return;
	const { $from } = view.state.selection;
	for (let d = $from.depth; d >= 1; d--) {
		if ($from.node(d).type === blockquote) {
			lift(view.state, view.dispatch);
			break;
		}
	}
}

/** Convierte el bloque actual al tipo indicado conservando su contenido. */
export function convertirBloque(
	view: EditorView,
	tipo: TipoBloqueMenu,
): boolean {
	const { nodes } = view.state.schema;
	if (tipo === "bullet" || tipo === "ordered" || tipo === "task") {
		sacarDeListas(view);
		sacarDeCita(view);
		if (
			nodes.paragraph &&
			view.state.selection.$from.parent.type !== nodes.paragraph
		) {
			setBlockType(nodes.paragraph)(view.state, view.dispatch);
		}
		const lista = tipo === "ordered" ? nodes.ordered_list : nodes.bullet_list;
		if (!lista) return false;
		const envuelto = wrapInList(lista)(view.state, view.dispatch);
		if (envuelto && tipo === "task" && nodes.list_item) {
			const { $from } = view.state.selection;
			for (let d = $from.depth; d >= 1; d--) {
				if ($from.node(d).type === nodes.list_item) {
					view.dispatch(
						view.state.tr.setNodeAttribute($from.before(d), "checked", false),
					);
					break;
				}
			}
		}
		view.focus();
		return envuelto;
	}

	sacarDeListas(view);
	if (tipo !== "cita") sacarDeCita(view);

	if (tipo === "parrafo" && nodes.paragraph) {
		setBlockType(nodes.paragraph)(view.state, view.dispatch);
	} else if (
		(tipo === "h1" || tipo === "h2" || tipo === "h3") &&
		nodes.heading
	) {
		setBlockType(nodes.heading, { level: Number(tipo[1]) })(
			view.state,
			view.dispatch,
		);
	} else if (tipo === "codigo" && nodes.code_block) {
		setBlockType(nodes.code_block)(view.state, view.dispatch);
	} else if (tipo === "cita" && nodes.blockquote) {
		if (
			nodes.paragraph &&
			view.state.selection.$from.parent.type !== nodes.paragraph
		) {
			setBlockType(nodes.paragraph)(view.state, view.dispatch);
		}
		let yaEnCita = false;
		const { $from } = view.state.selection;
		for (let d = $from.depth; d >= 1; d--) {
			if ($from.node(d).type === nodes.blockquote) yaEnCita = true;
		}
		if (!yaEnCita) wrapIn(nodes.blockquote)(view.state, view.dispatch);
	}
	view.focus();
	return true;
}

/** Aumenta o reduce la sangría del elemento de lista actual (o sale de la lista). */
export function cambiarSangriaLista(
	view: EditorView,
	direccion: "anidar" | "sacar",
): boolean {
	const listItem = view.state.schema.nodes.list_item;
	if (!listItem) return false;
	const ok =
		direccion === "anidar"
			? sinkListItem(listItem)(view.state, view.dispatch)
			: liftListItem(listItem)(view.state, view.dispatch);
	view.focus();
	return ok;
}

/** Ejecuta una acción estructural sobre la tabla en la que está el cursor. */
export function ejecutarAccionTabla(ctx: Ctx, accion: AccionTablaMenu): void {
	const view = ctx.get(editorViewCtx);
	if (accion === "eliminarFila") {
		deleteRow(view.state, view.dispatch);
		view.focus();
		return;
	}
	if (accion === "eliminarColumna") {
		deleteColumn(view.state, view.dispatch);
		view.focus();
		return;
	}
	const comandos = ctx.get(commandsCtx);
	const mapa = {
		filaArriba: addRowBeforeCommand.key,
		filaAbajo: addRowAfterCommand.key,
		columnaIzquierda: addColBeforeCommand.key,
		columnaDerecha: addColAfterCommand.key,
	};
	comandos.call(mapa[accion]);
	view.focus();
}
