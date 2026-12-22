import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { Plus, Table2, Type } from "lucide-react";
import {
	type RefObject,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import {
	aplicarFormatoTexto,
	cambiarSangriaLista,
	convertirBloque,
	ejecutarAccionTabla,
} from "./accionesMenuEditor";
import {
	type ContextoMenuEditor,
	detectarContextoEditor,
	posicionarEnClicDerecho,
} from "./contextoMenuEditor";
import {
	BarraFormatoMenu,
	OPCIONES_BLOQUE,
	OPCIONES_INSERTAR,
	OpcionesTablaMenu,
} from "./gruposMenuEditor";
import {
	accionPortapapeles,
	duplicarBloque,
	eliminarBloque,
	gestionarEnlace,
	insertarEnEditor,
	moverBloque,
} from "./operacionesBloqueEditor";
import {
	ajustarPosicionFlotante,
	ItemMenuEditor,
	manejarTeclasMenu,
	SeparadorMenu,
	SubmenuEditor,
} from "./SubmenuEditor";
import {
	SeccionBloqueMenu,
	SeccionEnlaceMenu,
	SeccionListaMenu,
	SeccionPortapapelesMenu,
} from "./seccionesMenuEditor";

interface EstadoMenu {
	x: number;
	y: number;
	contexto: ContextoMenuEditor;
}

type SubmenuActivo = "convertir" | "insertar" | "tabla" | null;

interface MenuContextualEditorProps {
	raiz: RefObject<HTMLElement | null>;
	obtenerCtx: () => Ctx | null;
	onTocar: () => void;
	onAbrirBusqueda?: () => void;
}

/**
 * Menú de clic derecho del editor markdown: formato rápido, portapapeles,
 * convertir bloque, insertar elementos, acciones de tabla/lista y bloque.
 * Shift+clic derecho conserva el menú nativo del navegador.
 */
export function MenuContextualEditor({
	raiz,
	obtenerCtx,
	onTocar,
	onAbrirBusqueda,
}: MenuContextualEditorProps) {
	const idMenu = useId();
	const anclaRef = useRef<HTMLSpanElement>(null);
	const popoverRef = useRef<HTMLDivElement>(null);
	const listaRef = useRef<HTMLDivElement>(null);
	const [menu, setMenu] = useState<EstadoMenu | null>(null);
	const [submenu, setSubmenu] = useState<SubmenuActivo>(null);

	const cerrar = useCallback(() => {
		setSubmenu(null);
		setMenu(null);
		const pop = popoverRef.current;
		if (pop?.matches(":popover-open")) pop.hidePopover();
	}, []);

	const ejecutar = (fn: (ctx: Ctx) => void, muta = true) => {
		const ctx = obtenerCtx();
		cerrar();
		if (!ctx) return;
		if (muta) onTocar();
		fn(ctx);
	};

	useEffect(() => {
		const contenedor = raiz.current;
		if (!contenedor) return;
		const onContextMenu = (e: MouseEvent) => {
			if (e.shiftKey) return;
			const ctx = obtenerCtx();
			if (!ctx) return;
			e.preventDefault();
			const view = ctx.get(editorViewCtx);
			posicionarEnClicDerecho(view, e.clientX, e.clientY);
			setSubmenu(null);
			setMenu({
				x: e.clientX,
				y: e.clientY,
				contexto: detectarContextoEditor(view.state),
			});
		};
		contenedor.addEventListener("contextmenu", onContextMenu);
		return () => contenedor.removeEventListener("contextmenu", onContextMenu);
	}, [raiz, obtenerCtx]);

	useEffect(() => {
		const pop = popoverRef.current;
		const ancla = anclaRef.current;
		if (!menu || !pop || !ancla) return;
		ancla.style.left = `${menu.x}px`;
		ancla.style.top = `${menu.y}px`;
		try {
			if (!pop.matches(":popover-open")) pop.showPopover({ source: ancla });
		} catch {
			if (!pop.matches(":popover-open")) pop.showPopover();
		}
		ajustarPosicionFlotante(pop, menu.x, menu.y);
		const onToggle = (ev: Event) => {
			if ((ev as ToggleEvent).newState === "closed") {
				setSubmenu(null);
				setMenu(null);
			}
		};
		pop.addEventListener("toggle", onToggle);
		window.addEventListener("scroll", cerrar, true);
		window.addEventListener("resize", cerrar);
		return () => {
			pop.removeEventListener("toggle", onToggle);
			window.removeEventListener("scroll", cerrar, true);
			window.removeEventListener("resize", cerrar);
		};
	}, [menu, cerrar]);

	const ctxMenu = menu?.contexto;
	const limpiarSubmenu = () => setSubmenu(null);

	return (
		<>
			<span
				ref={anclaRef}
				aria-hidden="true"
				className="pointer-events-none fixed size-0"
			/>
			<div
				ref={popoverRef}
				id={idMenu}
				popover="auto"
				className="inset-auto m-0 w-60 overflow-visible rounded-lg border border-borde bg-superficie p-1 text-tinta shadow-flotante"
			>
				{ctxMenu && (
					<div
						ref={listaRef}
						role="menu"
						aria-label="Opciones del editor"
						onKeyDown={(e) => {
							if (e.key === "Escape") {
								e.preventDefault();
								cerrar();
								obtenerCtx()?.get(editorViewCtx).focus();
								return;
							}
							manejarTeclasMenu(e.nativeEvent, listaRef.current);
						}}
					>
						<BarraFormatoMenu
							contexto={ctxMenu}
							onHover={limpiarSubmenu}
							onFormato={(formato) =>
								ejecutar((ctx) =>
									aplicarFormatoTexto(ctx.get(editorViewCtx), formato),
								)
							}
							onEnlace={() =>
								ejecutar((ctx) =>
									gestionarEnlace(ctx, "editar", ctxMenu.enlace),
								)
							}
						/>
						<SeparadorMenu />
						<SeccionPortapapelesMenu
							haySeleccion={ctxMenu.haySeleccion}
							onHover={limpiarSubmenu}
							onAccion={(accion) =>
								ejecutar((ctx) => {
									void accionPortapapeles(ctx.get(editorViewCtx), accion);
								}, accion !== "copiar")
							}
						/>
						{ctxMenu.enlace && (
							<SeccionEnlaceMenu
								enlace={ctxMenu.enlace}
								onHover={limpiarSubmenu}
								onCerrar={cerrar}
								onQuitar={() =>
									ejecutar((ctx) =>
										gestionarEnlace(ctx, "quitar", ctxMenu.enlace),
									)
								}
							/>
						)}
						<SeparadorMenu />
						<SubmenuEditor
							texto="Convertir en"
							icono={Type}
							abierto={submenu === "convertir"}
							onAbrir={() => setSubmenu("convertir")}
							onCerrar={limpiarSubmenu}
						>
							{OPCIONES_BLOQUE.map(({ tipo, texto, icono, separarAntes }) => (
								<div key={tipo}>
									{separarAntes && <SeparadorMenu />}
									<ItemMenuEditor
										texto={texto}
										icono={icono}
										activo={ctxMenu.bloque === tipo}
										onElegir={() =>
											ejecutar((ctx) =>
												convertirBloque(ctx.get(editorViewCtx), tipo),
											)
										}
									/>
								</div>
							))}
						</SubmenuEditor>
						<SubmenuEditor
							texto="Insertar"
							icono={Plus}
							abierto={submenu === "insertar"}
							onAbrir={() => setSubmenu("insertar")}
							onCerrar={limpiarSubmenu}
						>
							{OPCIONES_INSERTAR.map(({ tipo, texto, icono, separarAntes }) => (
								<div key={tipo}>
									{separarAntes && <SeparadorMenu />}
									<ItemMenuEditor
										texto={texto}
										icono={icono}
										onElegir={() =>
											ejecutar((ctx) => insertarEnEditor(ctx, tipo))
										}
									/>
								</div>
							))}
						</SubmenuEditor>
						{ctxMenu.enTabla && (
							<SubmenuEditor
								texto="Tabla"
								icono={Table2}
								abierto={submenu === "tabla"}
								onAbrir={() => setSubmenu("tabla")}
								onCerrar={limpiarSubmenu}
							>
								<OpcionesTablaMenu
									onAccion={(accion) =>
										ejecutar((ctx) => ejecutarAccionTabla(ctx, accion))
									}
								/>
							</SubmenuEditor>
						)}
						{ctxMenu.enLista && (
							<SeccionListaMenu
								puedeAnidar={ctxMenu.puedeAnidarLista}
								onHover={limpiarSubmenu}
								onSangria={(dir) =>
									ejecutar((ctx) =>
										cambiarSangriaLista(ctx.get(editorViewCtx), dir),
									)
								}
							/>
						)}
						<SeparadorMenu />
						<SeccionBloqueMenu
							puedeMoverArriba={ctxMenu.puedeMoverArriba}
							puedeMoverAbajo={ctxMenu.puedeMoverAbajo}
							onHover={limpiarSubmenu}
							onDuplicar={() =>
								ejecutar((ctx) => duplicarBloque(ctx.get(editorViewCtx)))
							}
							onMover={(dir) =>
								ejecutar((ctx) => moverBloque(ctx.get(editorViewCtx), dir))
							}
							onAbrirBusqueda={
								onAbrirBusqueda
									? () => {
											cerrar();
											onAbrirBusqueda();
										}
									: undefined
							}
							onEliminar={() =>
								ejecutar((ctx) => eliminarBloque(ctx.get(editorViewCtx)))
							}
						/>
					</div>
				)}
			</div>
		</>
	);
}
