import { useLocation } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";

/**
 * Barra de pestañas de una página dividida en secciones (cada pestaña es un `<Link>` con `pestanaProps`).
 * Si no caben se desplaza a lo ancho y deja a la vista la activa (`aria-current`).
 */
export function Pestanas({
	etiqueta,
	children,
}: {
	etiqueta: string;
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
			className="desvanecer-bordes relative flex gap-x-1 overflow-x-auto overscroll-x-contain border-b [scrollbar-width:none] border-borde"
		>
			{children}
		</nav>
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
