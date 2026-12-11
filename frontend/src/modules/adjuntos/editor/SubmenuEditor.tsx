import { Check, ChevronRight, type LucideIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/core/utils/cn";

export interface ItemMenuEditorProps {
	texto: string;
	icono: LucideIcon;
	atajo?: string;
	activo?: boolean;
	deshabilitado?: boolean;
	peligrosa?: boolean;
	onHover?: () => void;
	onElegir: () => void;
}

/** Fila de acción del menú contextual del editor. */
export function ItemMenuEditor({
	texto,
	icono: Icono,
	atajo,
	activo,
	deshabilitado,
	peligrosa,
	onHover,
	onElegir,
}: ItemMenuEditorProps) {
	const clases = cn(
		"flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-tinta-suave outline-none transition-colors hover:bg-elevada hover:text-tinta focus-visible:bg-elevada focus-visible:text-tinta disabled:pointer-events-none disabled:opacity-40",
		peligrosa && "text-rose-400 hover:bg-rose-950/60 hover:text-rose-300",
	);
	const contenido = (
		<>
			<Icono aria-hidden className="size-3.5 shrink-0 text-tinta-tenue" />
			<span className="min-w-0 flex-1 truncate">{texto}</span>
			{activo && (
				<Check aria-hidden className="size-3.5 shrink-0 text-indigo-400" />
			)}
			{atajo && (
				<span
					aria-hidden="true"
					className="ml-auto pl-3 text-[11px] text-tinta-tenue"
				>
					{atajo}
				</span>
			)}
		</>
	);

	if (activo !== undefined) {
		return (
			<button
				type="button"
				role="menuitemcheckbox"
				aria-checked={activo}
				disabled={deshabilitado}
				onMouseEnter={onHover}
				onClick={onElegir}
				className={clases}
			>
				{contenido}
			</button>
		);
	}

	return (
		<button
			type="button"
			role="menuitem"
			disabled={deshabilitado}
			onMouseEnter={onHover}
			onClick={onElegir}
			className={clases}
		>
			{contenido}
		</button>
	);
}

/** Separador semántico entre grupos de opciones del menú. */
export function SeparadorMenu() {
	return <hr className="my-1 border-borde" />;
}

/** Calcula coordenadas dentro del viewport para un menú flotante. */
export function ajustarPosicionFlotante(
	el: HTMLElement,
	x: number,
	y: number,
): void {
	const rect = el.getBoundingClientRect();
	const margen = 8;
	const maxX = Math.max(margen, window.innerWidth - rect.width - margen);
	const maxY = Math.max(margen, window.innerHeight - rect.height - margen);
	el.style.left = `${Math.max(margen, Math.min(x, maxX))}px`;
	el.style.top = `${Math.max(margen, Math.min(y, maxY))}px`;
}

/** Navegación por teclado (flechas, Inicio/Fin) en un contenedor de menú. */
export function manejarTeclasMenu(
	evento: KeyboardEvent,
	contenedor: HTMLElement | null,
): boolean {
	if (!contenedor) return false;
	const claves = ["ArrowDown", "ArrowUp", "Home", "End"];
	if (!claves.includes(evento.key)) return false;
	const botones = [
		...contenedor.querySelectorAll<HTMLButtonElement>(
			'button[role^="menuitem"]:not(:disabled)',
		),
	].filter((b) => b.closest('[role="menu"]') === contenedor);
	if (botones.length === 0) return false;
	const actual = botones.indexOf(document.activeElement as HTMLButtonElement);
	let siguiente = 0;
	if (evento.key === "Home") siguiente = 0;
	else if (evento.key === "End") siguiente = botones.length - 1;
	else if (evento.key === "ArrowDown")
		siguiente = actual < 0 ? 0 : (actual + 1) % botones.length;
	else siguiente = actual <= 0 ? botones.length - 1 : actual - 1;
	evento.preventDefault();
	evento.stopPropagation();
	botones[siguiente]?.focus({ preventScroll: true });
	return true;
}

interface SubmenuEditorProps {
	texto: string;
	icono: LucideIcon;
	abierto: boolean;
	onAbrir: () => void;
	onCerrar: () => void;
	children: ReactNode;
}

/** Disparador y panel lateral de submenú dentro del menú contextual del editor. */
export function SubmenuEditor({
	texto,
	icono: Icono,
	abierto,
	onAbrir,
	onCerrar,
	children,
}: SubmenuEditorProps) {
	const id = useId();
	const disparadorRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const [estilo, setEstilo] = useState<{ left: number; top: number }>({
		left: 0,
		top: 0,
	});

	useEffect(() => {
		if (!abierto || !disparadorRef.current || !panelRef.current) return;
		const r = disparadorRef.current.getBoundingClientRect();
		const panel = panelRef.current.getBoundingClientRect();
		const margen = 8;
		const cabeDerecha = r.right + panel.width + margen <= window.innerWidth;
		const left = cabeDerecha
			? r.right + 4
			: Math.max(margen, r.left - panel.width - 4);
		const top = Math.max(
			margen,
			Math.min(r.top - 4, window.innerHeight - panel.height - margen),
		);
		setEstilo({ left, top });
	}, [abierto]);

	return (
		<div className="relative">
			<button
				ref={disparadorRef}
				type="button"
				role="menuitem"
				aria-haspopup="menu"
				aria-expanded={abierto}
				aria-controls={abierto ? id : undefined}
				onMouseEnter={onAbrir}
				onClick={onAbrir}
				onKeyDown={(e) => {
					if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						e.stopPropagation();
						onAbrir();
						requestAnimationFrame(() =>
							panelRef.current
								?.querySelector<HTMLButtonElement>("button")
								?.focus(),
						);
					}
				}}
				className={cn(
					"flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-tinta-suave outline-none transition-colors hover:bg-elevada hover:text-tinta focus-visible:bg-elevada focus-visible:text-tinta",
					abierto && "bg-elevada text-tinta",
				)}
			>
				<Icono aria-hidden className="size-3.5 shrink-0 text-tinta-tenue" />
				<span className="min-w-0 flex-1 truncate">{texto}</span>
				<ChevronRight
					aria-hidden="true"
					className="size-3.5 shrink-0 text-tinta-tenue"
				/>
			</button>
			{abierto && (
				<div
					ref={panelRef}
					id={id}
					role="menu"
					aria-label={texto}
					style={{ left: estilo.left, top: estilo.top }}
					onKeyDown={(e) => {
						if (e.key === "ArrowLeft" || e.key === "Escape") {
							e.preventDefault();
							e.stopPropagation();
							onCerrar();
							disparadorRef.current?.focus();
							return;
						}
						manejarTeclasMenu(e.nativeEvent, panelRef.current);
					}}
					className="fixed z-50 w-52 rounded-lg border border-borde bg-superficie p-1 shadow-flotante"
				>
					{children}
				</div>
			)}
		</div>
	);
}
