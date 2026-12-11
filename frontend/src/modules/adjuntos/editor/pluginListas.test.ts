import { Schema } from "@milkdown/kit/prose/model";
import { EditorState, TextSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it } from "vitest";
import { sacarDeListaConBackspace } from "./pluginListas";

const esquema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "inline*" },
		bullet_list: { group: "block", content: "list_item+" },
		ordered_list: { group: "block", content: "list_item+" },
		list_item: {
			content: "paragraph block*",
			attrs: { checked: { default: null } },
		},
		text: { group: "inline" },
	},
});

const { doc, paragraph, bullet_list, ordered_list, list_item } = esquema.nodes;
const t = (texto: string) => esquema.text(texto);

function ejecutarBackspace(estado: EditorState) {
	let siguiente = estado;
	const ejecutado = sacarDeListaConBackspace(list_item)(estado, (tr) => {
		siguiente = estado.apply(tr);
	});
	return { ejecutado, estado: siguiente };
}

describe("sacarDeListaConBackspace", () => {
	it("saca un segundo elemento vacío fuera de la lista en vez de dejarlo indentado dentro del primero", () => {
		const documento = doc.create(null, [
			bullet_list.create(null, [
				list_item.create(null, [paragraph.create(null, t("Uno"))]),
				list_item.create(null, [paragraph.create()]),
			]),
		]);
		// Posición dentro del segundo paragraph vacío: 0 doc, 1 ul, 2 li, 3 p("Uno")=5 -> 8 li2 -> 9 p2 -> 10 cursor
		const posSegundo = documento.content.size - 3;
		const inicial = EditorState.create({
			doc: documento,
			selection: TextSelection.create(documento, posSegundo),
		});

		const { ejecutado, estado } = ejecutarBackspace(inicial);

		expect(ejecutado).toBe(true);
		expect(estado.doc.childCount).toBe(2);
		expect(estado.doc.child(0).type.name).toBe("bullet_list");
		expect(estado.doc.child(0).childCount).toBe(1);
		expect(estado.doc.child(0).firstChild?.childCount).toBe(1);
		expect(estado.doc.child(1).type.name).toBe("paragraph");
		expect(estado.doc.child(1).textContent).toBe("");
	});

	it("saca un elemento con texto en medio de la lista dividiéndola limpiamente", () => {
		const documento = doc.create(null, [
			ordered_list.create(null, [
				list_item.create(null, [paragraph.create(null, t("Uno"))]),
				list_item.create(null, [paragraph.create(null, t("Dos"))]),
				list_item.create(null, [paragraph.create(null, t("Tres"))]),
			]),
		]);
		let posDos = 0;
		documento.descendants((nodo, pos) => {
			if (nodo.isText && nodo.text === "Dos") posDos = pos;
		});
		const inicial = EditorState.create({
			doc: documento,
			selection: TextSelection.create(documento, posDos),
		});

		const { ejecutado, estado } = ejecutarBackspace(inicial);

		expect(ejecutado).toBe(true);
		expect(estado.doc.childCount).toBe(3);
		expect(estado.doc.child(0).type.name).toBe("ordered_list");
		expect(estado.doc.child(1).type.name).toBe("paragraph");
		expect(estado.doc.child(1).textContent).toBe("Dos");
		expect(estado.doc.child(2).type.name).toBe("ordered_list");
	});

	it("saca un elemento de lista de tareas a párrafo normal", () => {
		const documento = doc.create(null, [
			bullet_list.create(null, [
				list_item.create({ checked: false }, [
					paragraph.create(null, t("Tarea 1")),
				]),
				list_item.create({ checked: false }, [paragraph.create()]),
			]),
		]);
		const posSegundo = documento.content.size - 3;
		const inicial = EditorState.create({
			doc: documento,
			selection: TextSelection.create(documento, posSegundo),
		});

		const { ejecutado, estado } = ejecutarBackspace(inicial);

		expect(ejecutado).toBe(true);
		expect(estado.doc.childCount).toBe(2);
		expect(estado.doc.child(1).type.name).toBe("paragraph");
	});

	it("en una lista anidada sube primero un nivel y con un segundo Backspace sale por completo", () => {
		const documento = doc.create(null, [
			bullet_list.create(null, [
				list_item.create(null, [
					paragraph.create(null, t("Padre")),
					bullet_list.create(null, [
						list_item.create(null, [paragraph.create(null, t("Hijo"))]),
					]),
				]),
			]),
		]);
		let posHijo = 0;
		documento.descendants((nodo, pos) => {
			if (nodo.isText && nodo.text === "Hijo") posHijo = pos;
		});
		const inicial = EditorState.create({
			doc: documento,
			selection: TextSelection.create(documento, posHijo),
		});

		const paso1 = ejecutarBackspace(inicial);
		expect(paso1.ejecutado).toBe(true);
		expect(paso1.estado.doc.childCount).toBe(1);
		expect(paso1.estado.doc.child(0).childCount).toBe(2);

		const paso2 = ejecutarBackspace(paso1.estado);
		expect(paso2.ejecutado).toBe(true);
		expect(paso2.estado.doc.childCount).toBe(2);
		expect(paso2.estado.doc.child(1).type.name).toBe("paragraph");
		expect(paso2.estado.doc.child(1).textContent).toBe("Hijo");
	});

	it("no interfiere si hay texto antes del cursor, hay selección o es un segundo párrafo del mismo ítem", () => {
		const documento = doc.create(null, [
			bullet_list.create(null, [
				list_item.create(null, [
					paragraph.create(null, t("Primero")),
					paragraph.create(null, t("Segundo")),
				]),
			]),
		]);
		let posPrimero = 0;
		let posSegundo = 0;
		documento.descendants((nodo, pos) => {
			if (nodo.isText && nodo.text === "Primero") posPrimero = pos;
			if (nodo.isText && nodo.text === "Segundo") posSegundo = pos;
		});

		const enMedio = EditorState.create({
			doc: documento,
			selection: TextSelection.create(documento, posPrimero + 2),
		});
		expect(ejecutarBackspace(enMedio).ejecutado).toBe(false);

		const conSeleccion = EditorState.create({
			doc: documento,
			selection: TextSelection.create(documento, posPrimero, posPrimero + 3),
		});
		expect(ejecutarBackspace(conSeleccion).ejecutado).toBe(false);

		const segundoParrafo = EditorState.create({
			doc: documento,
			selection: TextSelection.create(documento, posSegundo),
		});
		expect(ejecutarBackspace(segundoParrafo).ejecutado).toBe(false);
	});
});
