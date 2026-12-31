import { useLocation } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "@/core/utils/cn";

/** Fila de enlaces que se desplaza a lo ancho: deja a la vista el activo (`aria-current`). */
export function NavDesplazable({
	etiqueta,
	className,
	children,
}: {
	etiqueta: string;
	className?: string;
	children: ReactNode;
}) {
	const nav = useRef<HTMLElement>(null);
	const ruta = useLocation({ select: (l) => l.pathname });
	// biome-ignore lint/correctness/useExhaustiveDependencies: al cambiar de ruta cambia el activo.
	useEffect(() => {
		const activo = nav.current?.querySelector<HTMLElement>(
			"[aria-current=page]",
		);
		if (!nav.current || !activo) return;
		nav.current.scrollLeft =
			activo.offsetLeft - (nav.current.clientWidth - activo.offsetWidth) / 2;
	}, [ruta]);
	return (
		<nav
			ref={nav}
			aria-label={etiqueta}
			className={cn(
				"desvanecer-bordes relative flex overflow-x-auto overscroll-x-contain",
				className,
			)}
		>
			{children}
		</nav>
	);
}

/** Barra de pestañas de una página dividida en secciones (cada pestaña es un `<Link>` con `pestanaProps`). */
export function Pestanas({
	etiqueta,
	children,
}: {
	etiqueta: string;
	children: ReactNode;
}) {
	return (
		<NavDesplazable
			etiqueta={etiqueta}
			className="gap-x-1 border-b border-borde"
		>
			{children}
		</NavDesplazable>
	);
}

/** Props de `<Link>` para una pestaña: subrayado índigo en la activa. */
export const pestanaProps = {
	className:
		"shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
	activeProps: { className: "border-indigo-500 text-tinta" },
	inactiveProps: {
		className: "border-transparent text-tinta-tenue hover:text-tinta",
	},
} as const;
