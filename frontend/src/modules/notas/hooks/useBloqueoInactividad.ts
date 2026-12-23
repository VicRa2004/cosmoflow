import { useEffect, useRef } from "react";

const EVENTOS = ["keydown", "pointerdown", "pointermove", "wheel", "input"];

/** Llama a `bloquear` tras `ms` sin actividad (y lo reintenta si no llegó a bloquear). */
export function useBloqueoInactividad(
	activo: boolean,
	bloquear: () => void,
	ms = 5 * 60 * 1000,
) {
	const ref = useRef(bloquear);
	ref.current = bloquear;
	useEffect(() => {
		if (!activo) return;
		let ultima = Date.now();
		// Por reloj y no con un solo temporizador: en segundo plano o al suspender se retrasan.
		const revisar = () => {
			if (Date.now() - ultima >= ms) ref.current();
		};
		const tocar = () => {
			revisar();
			ultima = Date.now();
		};
		const opciones = { capture: true, passive: true };
		for (const e of EVENTOS) window.addEventListener(e, tocar, opciones);
		document.addEventListener("visibilitychange", revisar);
		const intervalo = setInterval(revisar, 10_000);
		return () => {
			for (const e of EVENTOS) window.removeEventListener(e, tocar, opciones);
			document.removeEventListener("visibilitychange", revisar);
			clearInterval(intervalo);
		};
	}, [activo, ms]);
}
