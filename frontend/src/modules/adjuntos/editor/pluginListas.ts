import type { Editor } from "@milkdown/kit/core";
import {
	listItemKeymap,
	listItemSchema,
} from "@milkdown/kit/preset/commonmark";
import type { NodeType } from "@milkdown/kit/prose/model";
import { liftListItem } from "@milkdown/kit/prose/schema-list";
import { type Command, TextSelection } from "@milkdown/kit/prose/state";
import { $shortcut } from "@milkdown/kit/utils";

/**
 * Al pulsar Backspace al inicio del primer bloque de un elemento de lista, lo saca
 * de la lista (o sube un nivel si está anidado) en lugar de unirlo como segundo
 * párrafo del elemento anterior (lo que dejaba el texto sin viñeta pero indentado).
 */
export function sacarDeListaConBackspace(listItemType: NodeType): Command {
	return (state, dispatch, view) => {
		const { selection } = state;
		if (!(selection instanceof TextSelection) || !selection.empty) return false;
		const { $from } = selection;
		if ($from.parentOffset !== 0) return false;
		if (view && !view.endOfTextblock("backward", state)) return false;
		if ($from.depth < 2 || $from.node(-1).type !== listItemType) return false;
		// En un segundo párrafo dentro del mismo elemento, Backspace debe unirlo con el anterior.
		if ($from.index(-1) !== 0) return false;
		return liftListItem(listItemType)(state, dispatch);
	};
}

const atajoSalirLista = $shortcut((ctx) => ({
	Backspace: {
		key: "Backspace",
		priority: 60,
		onRun: () => sacarDeListaConBackspace(listItemSchema.type(ctx)),
	},
}));

/**
 * Sustituye `LiftFirstListItem` de CommonMark (que llamaba a `joinBackward` antes
 * que a `liftListItem` y también interceptaba la tecla `Delete`).
 */
export function configurarListas(editor: Editor): void {
	editor
		.config((ctx) => {
			ctx.update(listItemKeymap.key, (prev) => ({
				...prev,
				LiftFirstListItem: { shortcuts: [] },
			}));
		})
		.use(atajoSalirLista);
}
