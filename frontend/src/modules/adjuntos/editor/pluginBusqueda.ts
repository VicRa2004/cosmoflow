import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import {
	Decoration,
	DecorationSet,
	type EditorView,
} from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

export interface CoincidenciaBusqueda {
	from: number;
	to: number;
}

export interface EstadoBusqueda {
	consulta: string;
	mayusculas: boolean;
	indice: number;
	coincidencias: CoincidenciaBusqueda[];
}

export const busquedaPluginKey = new PluginKey<EstadoBusqueda>(
	"busquedaEditor",
);

const ESTADO_VACIO: EstadoBusqueda = {
	consulta: "",
	mayusculas: false,
	indice: 0,
	coincidencias: [],
};

/** Busca todas las ocurrencias de `consulta` dentro de los nodos de texto del documento. */
export function buscarCoincidencias(
	doc: ProseNode,
	consulta: string,
	mayusculas: boolean,
): CoincidenciaBusqueda[] {
	if (!consulta) return [];
	const aguja = mayusculas ? consulta : consulta.toLowerCase();
	const resultado: CoincidenciaBusqueda[] = [];
	doc.descendants((nodo, pos) => {
		if (!nodo.isText || !nodo.text) return;
		const texto = mayusculas ? nodo.text : nodo.text.toLowerCase();
		let desde = 0;
		while (desde <= texto.length - aguja.length) {
			const i = texto.indexOf(aguja, desde);
			if (i === -1) break;
			resultado.push({ from: pos + i, to: pos + i + aguja.length });
			desde = i + aguja.length;
		}
	});
	return resultado;
}

function decoracionesDe(doc: ProseNode, estado: EstadoBusqueda): DecorationSet {
	if (estado.coincidencias.length === 0) return DecorationSet.empty;
	return DecorationSet.create(
		doc,
		estado.coincidencias.map((c, i) =>
			Decoration.inline(c.from, c.to, {
				class:
					i === estado.indice
						? "busqueda-coincidencia busqueda-actual"
						: "busqueda-coincidencia",
			}),
		),
	);
}

/** Plugin de Milkdown/ProseMirror que resalta las coincidencias de búsqueda en vivo. */
export const pluginBusqueda = $prose(
	() =>
		new Plugin<EstadoBusqueda>({
			key: busquedaPluginKey,
			state: {
				init: () => ESTADO_VACIO,
				apply(tr, previo, _oldState, newState) {
					const meta = tr.getMeta(busquedaPluginKey) as
						| Partial<
								Pick<EstadoBusqueda, "consulta" | "mayusculas" | "indice">
						  >
						| undefined;
					if (!meta && !tr.docChanged) return previo;
					const consulta = meta?.consulta ?? previo.consulta;
					const mayusculas = meta?.mayusculas ?? previo.mayusculas;
					const coincidencias = buscarCoincidencias(
						newState.doc,
						consulta,
						mayusculas,
					);
					const indiceCrudo = meta?.indice ?? previo.indice;
					const indice =
						coincidencias.length === 0
							? 0
							: ((indiceCrudo % coincidencias.length) + coincidencias.length) %
								coincidencias.length;
					return { consulta, mayusculas, indice, coincidencias };
				},
			},
			props: {
				decorations(state) {
					const est = busquedaPluginKey.getState(state);
					return est ? decoracionesDe(state.doc, est) : DecorationSet.empty;
				},
			},
		}),
);

/** Actualiza consulta/opciones de búsqueda y desplaza a la coincidencia activa. */
export function actualizarBusqueda(
	view: EditorView,
	cambio: Partial<Pick<EstadoBusqueda, "consulta" | "mayusculas" | "indice">>,
	enfocarCoincidencia = true,
): EstadoBusqueda {
	const tr = view.state.tr.setMeta(busquedaPluginKey, cambio);
	view.dispatch(tr);
	const est = busquedaPluginKey.getState(view.state) ?? ESTADO_VACIO;
	const actual = est.coincidencias[est.indice];
	if (enfocarCoincidencia && actual) {
		view.dispatch(
			view.state.tr
				.setSelection(
					TextSelection.create(view.state.doc, actual.from, actual.to),
				)
				.scrollIntoView(),
		);
	}
	return est;
}

/** Reemplaza la coincidencia activa y avanza a la siguiente. */
export function reemplazarActual(
	view: EditorView,
	reemplazo: string,
): EstadoBusqueda {
	const est = busquedaPluginKey.getState(view.state) ?? ESTADO_VACIO;
	const actual = est.coincidencias[est.indice];
	if (!actual) return est;
	const tr = view.state.tr.insertText(reemplazo, actual.from, actual.to);
	view.dispatch(tr.scrollIntoView());
	return busquedaPluginKey.getState(view.state) ?? ESTADO_VACIO;
}

/** Reemplaza todas las coincidencias actuales en una sola transacción deshacible. */
export function reemplazarTodas(view: EditorView, reemplazo: string): number {
	const est = busquedaPluginKey.getState(view.state) ?? ESTADO_VACIO;
	if (est.coincidencias.length === 0) return 0;
	const tr = view.state.tr;
	// De atrás hacia adelante para que los desplazamientos no invaliden posiciones previas.
	for (let i = est.coincidencias.length - 1; i >= 0; i--) {
		const { from, to } = est.coincidencias[i];
		tr.insertText(reemplazo, from, to);
	}
	view.dispatch(tr.scrollIntoView());
	return est.coincidencias.length;
}
