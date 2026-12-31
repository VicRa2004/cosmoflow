import { type RefObject, useEffect } from "react";

/**
 * Publica en `--teclado` cuánto tapa el teclado virtual, para que la barra de formato
 * quede justo encima en móvil: `position: fixed` no lo descuenta.
 */
export function useAlturaTeclado(raiz: RefObject<HTMLElement | null>) {
	useEffect(() => {
		const vista = window.visualViewport;
		if (!vista) return;
		const medir = () => {
			const tapado = window.innerHeight - vista.height - vista.offsetTop;
			raiz.current?.style.setProperty("--teclado", `${Math.max(0, tapado)}px`);
		};
		vista.addEventListener("resize", medir);
		vista.addEventListener("scroll", medir);
		return () => {
			vista.removeEventListener("resize", medir);
			vista.removeEventListener("scroll", medir);
		};
	}, [raiz]);
}
