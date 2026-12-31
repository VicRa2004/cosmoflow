import { Crepe } from "@milkdown/crepe";
import "@milkdown/crepe/theme/common/style.css";
import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { TextSelection } from "@milkdown/kit/prose/state";
import {
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import { useFieldContext } from "@/core/components/form/contextos";
import { cn } from "@/core/utils/cn";
import { type AmbitoAdjunto, adjuntosApi } from "../api/adjuntosApi";
import { BuscarReemplazarEditor } from "../editor/BuscarReemplazarEditor";
import {
	etiquetasBloques,
	etiquetasCodeMirror,
	etiquetasEnlaces,
	etiquetasToolbar,
	PLACEHOLDER_EDITOR,
} from "../editor/configCrepe";
import { MenuContextualEditor } from "../editor/MenuContextualEditor";
import { pluginBusqueda } from "../editor/pluginBusqueda";
import { configurarListas } from "../editor/pluginListas";
import {
	CONSULTA_MENCION,
	enlacesPegables,
	filtrarMencionables,
	insertarMencion,
	type Mencionable,
	marcarEnlaces,
} from "../editor/pluginMenciones";
import { useAlturaTeclado } from "../editor/useAlturaTeclado";
import { useMenuEditor } from "../editor/useMenuEditor";
import { reglaWikilink, useWikilinks } from "../editor/useWikilinks";
import {
	convertirWikilinks,
	fueraDeCodigo,
	restaurarWikilinks,
} from "../editor/wikilinks";
import { useSubirAdjuntoMutation } from "../hooks/useSubirAdjuntoMutation";
import type { AmbitoWikilinks } from "./ContenidoMarkdown";

export interface AccionesEditorMarkdown {
	enfocarInicio: () => void;
	abrirBusqueda: () => void;
	irAEncabezado: (indice: number) => void;
}

interface EditorMarkdownProps {
	label: string;
	placeholder?: string;
	className?: string;
	/** En una tarea o nota compartida: las imágenes se comparten con sus miembros. */
	ambito?: AmbitoAdjunto;
	/** Con ella, `@` abre el menú para mencionar a una de estas personas. */
	mencionables?: Mencionable[];
	/** Dónde buscar las notas de los `[[wikilinks]]`; sin él, en las personales. */
	wikilinks?: AmbitoWikilinks;
	/** Ni `[[` busca notas ni los enlaces se abren: lo escrito no sale del navegador. */
	sinBuscarNotas?: boolean;
	/** Permite a la cabecera o al título interactuar con el editor (foco, búsqueda, índice). */
	accionesRef?: RefObject<AccionesEditorMarkdown | null>;
}

/**
 * Campo markdown tipo Notion (Milkdown Crepe): `/` abre el menú de bloques, clic
 * derecho abre opciones rápidas, al seleccionar texto sale la barra de formato,
 * `Ctrl+H` busca y reemplaza, subir/pegar imágenes las envía a `/api/adjuntos`,
 * `[[` enlaza una nota y, con `mencionables`, `@` menciona a alguien. Guarda markdown.
 */
export function EditorMarkdown({
	label,
	placeholder,
	className,
	ambito,
	mencionables,
	wikilinks,
	sinBuscarNotas,
	accionesRef,
}: EditorMarkdownProps) {
	const campo = useFieldContext<string>();
	const raiz = useRef<HTMLFieldSetElement>(null);
	useAlturaTeclado(raiz);
	const ctxRef = useRef<Ctx | null>(null);
	const tocadoRef = useRef(false);
	const subir = useSubirAdjuntoMutation(ambito);
	const subirRef = useRef(subir.mutateAsync);
	subirRef.current = subir.mutateAsync;
	const cambiarRef = useRef(campo.handleChange);
	cambiarRef.current = campo.handleChange;
	const [busqueda, setBusqueda] = useState<{
		abierta: boolean;
		inicial?: string;
	}>({ abierta: false });

	const menciones = useMenuEditor(raiz, {
		activo: !!mencionables,
		patron: CONSULTA_MENCION,
		etiqueta: "Mencionar a",
		opciones: (texto) => filtrarMencionables(mencionables ?? [], texto),
		insertar: insertarMencion,
	});
	const enlacesNotas = useWikilinks(raiz, wikilinks, !sinBuscarNotas);
	const volcarRef = useRef<(() => void) | null>(null);
	// Layout: corre antes que los efectos de limpieza del formulario, que guardan al salir.
	useLayoutEffect(() => () => volcarRef.current?.(), []);

	const obtenerCtx = useCallback(() => ctxRef.current, []);
	const marcarTocado = useCallback(() => {
		tocadoRef.current = true;
	}, []);

	const abrirBusqueda = useCallback(() => {
		const ctx = ctxRef.current;
		let inicial: string | undefined;
		if (ctx) {
			const { state } = ctx.get(editorViewCtx);
			if (!state.selection.empty) {
				const sel = state.doc.textBetween(
					state.selection.from,
					state.selection.to,
					" ",
				);
				if (sel.length <= 120) inicial = sel;
			}
		}
		setBusqueda({ abierta: true, inicial });
	}, []);

	useEffect(() => {
		if (!accionesRef) return;
		accionesRef.current = {
			enfocarInicio: () => {
				const ctx = ctxRef.current;
				if (!ctx) return;
				const view = ctx.get(editorViewCtx);
				view.dispatch(
					view.state.tr.setSelection(TextSelection.atStart(view.state.doc)),
				);
				view.focus();
			},
			abrirBusqueda,
			irAEncabezado: (indice) => {
				const ctx = ctxRef.current;
				if (!ctx) return;
				const view = ctx.get(editorViewCtx);
				let actual = 0;
				let posDestino: number | null = null;
				view.state.doc.descendants((nodo, pos) => {
					if (posDestino !== null) return false;
					if (nodo.type.name === "heading") {
						if (actual === indice) {
							posDestino = pos + 1;
							return false;
						}
						actual++;
					}
				});
				if (posDestino === null) return;
				view.dispatch(
					view.state.tr
						.setSelection(
							TextSelection.near(view.state.doc.resolve(posDestino)),
						)
						.scrollIntoView(),
				);
				const dom = view.domAtPos(posDestino).node;
				const el = dom instanceof Element ? dom : dom.parentElement;
				el?.scrollIntoView({ behavior: "smooth", block: "center" });
				view.focus();
			},
		};
		return () => {
			accionesRef.current = null;
		};
	}, [accionesRef, abrirBusqueda]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: el valor inicial se lee una vez; después manda el editor
	useEffect(() => {
		const contenedor = raiz.current;
		// Crepe normaliza el documento al abrirlo: eso no cuenta como un cambio del usuario.
		tocadoRef.current = false;
		const marcar = () => {
			tocadoRef.current = true;
		};
		for (const evento of ["keydown", "pointerdown", "paste", "drop"])
			contenedor?.addEventListener(evento, marcar, {
				capture: true,
				once: true,
			});

		const onTecla = (e: KeyboardEvent) => {
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "h") {
				e.preventDefault();
				abrirBusqueda();
			}
		};
		const onClickEnlace = (e: MouseEvent) => {
			if (!e.ctrlKey && !e.metaKey) return;
			const enlace = (e.target as HTMLElement).closest<HTMLAnchorElement>(
				'a[href^="http"]',
			);
			if (!enlace) return;
			e.preventDefault();
			window.open(enlace.href, "_blank", "noopener,noreferrer");
		};
		contenedor?.addEventListener("keydown", onTecla);
		contenedor?.addEventListener("click", onClickEnlace);

		const crepe = new Crepe({
			root: contenedor,
			defaultValue: fueraDeCodigo(campo.state.value, convertirWikilinks),
			features: { [Crepe.Feature.Latex]: false },
			featureConfigs: {
				[Crepe.Feature.Placeholder]: {
					text: placeholder ?? PLACEHOLDER_EDITOR,
				},
				[Crepe.Feature.BlockEdit]: etiquetasBloques,
				[Crepe.Feature.Toolbar]: etiquetasToolbar,
				[Crepe.Feature.CodeMirror]: {
					...etiquetasCodeMirror,
					onCopy: () => toast.success("Código copiado"),
				},
				[Crepe.Feature.LinkTooltip]: {
					...etiquetasEnlaces,
					onCopyLink: () => toast.success("Enlace copiado"),
				},
				[Crepe.Feature.ImageBlock]: {
					onUpload: async (archivo) => (await subirRef.current(archivo)).url,
					// shortcut: el blob URL no se libera hasta recargar; basta para una sesión de edición.
					proxyDomURL: async (url) =>
						url.startsWith("/api/adjuntos/")
							? URL.createObjectURL(await adjuntosApi.descargar(url))
							: url,
					blockUploadButton: "Subir imagen",
					blockConfirmButton: "Confirmar",
					blockCaptionPlaceholderText: "Pie de imagen",
					blockUploadPlaceholderText: "o pega un enlace",
					inlineUploadPlaceholderText: "o pega un enlace",
				},
			},
		});
		if (menciones.plugin) crepe.editor.use(menciones.plugin);
		if (enlacesNotas.plugin) crepe.editor.use(enlacesNotas.plugin);
		crepe.editor.use(reglaWikilink).use(enlacesPegables).use(pluginBusqueda);
		configurarListas(crepe.editor);
		marcarEnlaces(crepe.editor);
		let ultimo: string;
		const avisar = (markdown: string) => {
			// Enfocar sin escribir no es un cambio, aunque Crepe haya normalizado el texto.
			if (markdown === ultimo) return;
			ultimo = markdown;
			if (tocadoRef.current) cambiarRef.current(restaurarWikilinks(markdown));
		};
		crepe.on((api) =>
			api.markdownUpdated((_ctx, markdown) => avisar(markdown)),
		);
		const creado = crepe.create();
		// Milkdown avisa con 200 ms de retraso: al salir (o perder el foco) se recoge lo último escrito.
		creado.then(() => {
			ctxRef.current = crepe.editor.ctx;
			ultimo = crepe.getMarkdown();
			volcarRef.current = () => avisar(crepe.getMarkdown());
		});
		return () => {
			contenedor?.removeEventListener("keydown", onTecla);
			contenedor?.removeEventListener("click", onClickEnlace);
			ctxRef.current = null;
			volcarRef.current = null;
			creado.then(() => crepe.destroy());
		};
	}, []);

	// Los menús van fuera del fieldset: dentro, el DOM es de Crepe.
	return (
		<>
			<BuscarReemplazarEditor
				abierto={busqueda.abierta}
				consultaInicial={busqueda.inicial}
				obtenerCtx={obtenerCtx}
				onTocar={marcarTocado}
				onCerrar={() => setBusqueda({ abierta: false })}
			/>
			<fieldset
				ref={raiz}
				onBlur={() => volcarRef.current?.()}
				aria-label={label}
				className={cn("editor-markdown min-w-0", className)}
			/>
			<MenuContextualEditor
				raiz={raiz}
				obtenerCtx={obtenerCtx}
				onTocar={marcarTocado}
				onAbrirBusqueda={abrirBusqueda}
			/>
			{menciones.menu}
			{enlacesNotas.menu}
		</>
	);
}
