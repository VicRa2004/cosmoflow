import { Schema } from "@milkdown/kit/prose/model";
import { EditorState, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { describe, expect, it } from "vitest";
import { aplicarFormatoTexto, convertirBloque } from "./accionesMenuEditor";
import { detectarContextoEditor } from "./contextoMenuEditor";
import {
	duplicarBloque,
	eliminarBloque,
	moverBloque,
} from "./operacionesBloqueEditor";

const esquema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "inline*" },
		heading: {
			group: "block",
			content: "inline*",
			attrs: { level: { default: 1 } },
		},
		blockquote: { group: "block", content: "block+" },
		code_block: { group: "block", content: "text*", code: true },
		bullet_list: { group: "block", content: "list_item+" },
		ordered_list: { group: "block", content: "list_item+" },
		list_item: {
			content: "paragraph block*",
			attrs: { checked: { default: null } },
		},
		text: { group: "inline" },
	},
	marks: {
		strong: {},
		emphasis: {},
		strike_through: {},
		inlineCode: {},
		link: { attrs: { href: { default: "" } } },
	},
});

const { doc, paragraph, heading, bullet_list, list_item } = esquema.nodes;
const t = (texto: string) => esquema.text(texto);

function crearViewFalsa(estadoInicial: EditorState): EditorView {
	const falsa = {
		state: estadoInicial,
		dispatch(tr: Parameters<EditorState["apply"]>[0]) {
			falsa.state = falsa.state.apply(tr);
		},
		focus() {},
	};
	return falsa as unknown as EditorView;
}

describe("acciones del menú contextual del editor", () => {
	it("detecta contexto de bloque, selección, marcas y movimiento", () => {
		const documento = doc.create(null, [
			heading.create({ level: 2 }, t("Sección")),
			paragraph.create(null, [
				esquema.text("Hola", [esquema.marks.strong.create()]),
			]),
		]);
		const posHola = documento.child(0).nodeSize + 1;
		const estado = EditorState.create({
			doc: documento,
			selection: TextSelection.create(documento, posHola, posHola + 4),
		});

		const ctx = detectarContextoEditor(estado);
		expect(ctx.haySeleccion).toBe(true);
		expect(ctx.marcas.negrita).toBe(true);
		expect(ctx.marcas.cursiva).toBe(false);
		expect(ctx.bloque).toBe("parrafo");
		expect(ctx.puedeMoverArriba).toBe(true);
		expect(ctx.puedeMoverAbajo).toBe(false);
	});

	it("convierte un elemento de lista a párrafo sacándolo limpiamente de la lista", () => {
		const documento = doc.create(null, [
			bullet_list.create(null, [
				list_item.create(null, [paragraph.create(null, t("Uno"))]),
				list_item.create(null, [paragraph.create(null, t("Dos"))]),
			]),
		]);
		let posDos = 0;
		documento.descendants((n, pos) => {
			if (n.isText && n.text === "Dos") posDos = pos;
		});
		const view = crearViewFalsa(
			EditorState.create({
				doc: documento,
				selection: TextSelection.create(documento, posDos),
			}),
		);

		convertirBloque(view, "parrafo");

		expect(view.state.doc.childCount).toBe(2);
		expect(view.state.doc.child(0).type.name).toBe("bullet_list");
		expect(view.state.doc.child(1).type.name).toBe("paragraph");
		expect(view.state.doc.child(1).textContent).toBe("Dos");
	});

	it("convierte un párrafo a título, lista de tareas, cita y bloque de código", () => {
		const documento = doc.create(null, [paragraph.create(null, t("Nota"))]);
		const view = crearViewFalsa(
			EditorState.create({
				doc: documento,
				selection: TextSelection.create(documento, 2),
			}),
		);

		convertirBloque(view, "h2");
		expect(view.state.doc.firstChild?.type.name).toBe("heading");
		expect(view.state.doc.firstChild?.attrs.level).toBe(2);

		convertirBloque(view, "task");
		expect(view.state.doc.firstChild?.type.name).toBe("bullet_list");
		expect(view.state.doc.firstChild?.firstChild?.attrs.checked).toBe(false);

		convertirBloque(view, "cita");
		expect(view.state.doc.firstChild?.type.name).toBe("blockquote");

		convertirBloque(view, "codigo");
		expect(view.state.doc.firstChild?.type.name).toBe("code_block");
		expect(view.state.doc.firstChild?.textContent).toBe("Nota");
	});

	it("aplica y limpia formato inline", () => {
		const documento = doc.create(null, [paragraph.create(null, t("Texto"))]);
		const view = crearViewFalsa(
			EditorState.create({
				doc: documento,
				selection: TextSelection.create(documento, 1, 6),
			}),
		);

		aplicarFormatoTexto(view, "negrita");
		aplicarFormatoTexto(view, "cursiva");
		expect(detectarContextoEditor(view.state).marcas.negrita).toBe(true);
		expect(detectarContextoEditor(view.state).marcas.cursiva).toBe(true);

		aplicarFormatoTexto(view, "limpiar");
		expect(detectarContextoEditor(view.state).marcas.negrita).toBe(false);
		expect(detectarContextoEditor(view.state).marcas.cursiva).toBe(false);
	});

	it("duplica, mueve arriba/abajo y elimina bloques", () => {
		const documento = doc.create(null, [
			paragraph.create(null, t("Primero")),
			paragraph.create(null, t("Segundo")),
		]);
		const view = crearViewFalsa(
			EditorState.create({
				doc: documento,
				selection: TextSelection.create(documento, 2),
			}),
		);

		expect(duplicarBloque(view)).toBe(true);
		expect(view.state.doc.childCount).toBe(3);
		expect(view.state.doc.child(1).textContent).toBe("Primero");

		expect(moverBloque(view, "abajo")).toBe(true);
		expect(view.state.doc.child(1).textContent).toBe("Segundo");
		expect(view.state.doc.child(2).textContent).toBe("Primero");

		expect(eliminarBloque(view)).toBe(true);
		expect(view.state.doc.childCount).toBe(2);
	});
});
