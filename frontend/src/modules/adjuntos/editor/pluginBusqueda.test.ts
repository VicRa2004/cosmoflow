import { Schema } from "@milkdown/kit/prose/model";
import { EditorState, Plugin } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { describe, expect, it } from "vitest";
import {
	actualizarBusqueda,
	buscarCoincidencias,
	busquedaPluginKey,
	type EstadoBusqueda,
	reemplazarActual,
	reemplazarTodas,
} from "./pluginBusqueda";

const esquema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "inline*" },
		text: { group: "inline" },
	},
});

const { doc, paragraph } = esquema.nodes;
const t = (texto: string) => esquema.text(texto);

function crearEstadoConBusqueda(lineas: string[]) {
	const documento = doc.create(
		null,
		lineas.map((l) => paragraph.create(null, l ? t(l) : null)),
	);
	const plugin = new Plugin<EstadoBusqueda>({
		key: busquedaPluginKey,
		state: {
			init: () => ({
				consulta: "",
				mayusculas: false,
				indice: 0,
				coincidencias: [],
			}),
			apply(tr, previo, _old, newState) {
				const meta = tr.getMeta(busquedaPluginKey) as
					| Partial<Pick<EstadoBusqueda, "consulta" | "mayusculas" | "indice">>
					| undefined;
				if (!meta && !tr.docChanged) return previo;
				const consulta = meta?.consulta ?? previo.consulta;
				const mayusculas = meta?.mayusculas ?? previo.mayusculas;
				const coincidencias = buscarCoincidencias(
					newState.doc,
					consulta,
					mayusculas,
				);
				const crudo = meta?.indice ?? previo.indice;
				const indice =
					coincidencias.length === 0
						? 0
						: ((crudo % coincidencias.length) + coincidencias.length) %
							coincidencias.length;
				return { consulta, mayusculas, indice, coincidencias };
			},
		},
	});
	const estado = EditorState.create({ doc: documento, plugins: [plugin] });
	const view = {
		state: estado,
		dispatch(tr: Parameters<EditorState["apply"]>[0]) {
			view.state = view.state.apply(tr);
		},
	};
	return view as unknown as EditorView;
}

describe("pluginBusqueda", () => {
	it("encuentra coincidencias respetando la opción de mayúsculas", () => {
		const documento = doc.create(null, [
			paragraph.create(null, t("Nota uno y nota dos")),
			paragraph.create(null, t("Otra NOTA aquí")),
		]);

		expect(buscarCoincidencias(documento, "nota", false)).toHaveLength(3);
		expect(buscarCoincidencias(documento, "nota", true)).toHaveLength(1);
		expect(buscarCoincidencias(documento, "", false)).toHaveLength(0);
	});

	it("reemplaza una coincidencia y luego todas las restantes", () => {
		const view = crearEstadoConBusqueda(["hola mundo hola", "HOLA otra vez"]);

		const inicial = actualizarBusqueda(view, { consulta: "hola" });
		expect(inicial.coincidencias).toHaveLength(3);

		const trasUno = reemplazarActual(view, "saludos");
		expect(view.state.doc.child(0).textContent).toBe("saludos mundo hola");
		expect(trasUno.coincidencias).toHaveLength(2);

		const reemplazadas = reemplazarTodas(view, "adiós");
		expect(reemplazadas).toBe(2);
		expect(view.state.doc.child(0).textContent).toBe("saludos mundo adiós");
		expect(view.state.doc.child(1).textContent).toBe("adiós otra vez");
	});
});
