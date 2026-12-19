import { useEffect, useMemo, useRef, useState } from "react";
import { useAuthStore } from "@/core/auth/store";
import { cumpleanosDeHoy } from "@/core/cumpleanos";
import { esTemporadaNavidena } from "@/core/navidad";
import { usePreferenciasQuery } from "@/modules/configuracion/hooks/usePreferencias";
import { usePerfilQuery } from "@/modules/usuarios/hooks/usePerfilQuery";
import { saludoFiestasPendiente } from "./Navidad";

const EMOJIS_CUMPLEANOS = ["🎂", "🎉", "🎈"] as const;

function leerYaSaludado(clave: string): boolean {
	try {
		return Boolean(localStorage.getItem(clave));
	} catch {
		return false;
	}
}

function marcarSaludado(clave: string): void {
	try {
		localStorage.setItem(clave, "1");
	} catch {
		// sin localStorage: no persiste entre recargas
	}
}

function esClickFueraDelDialogo(
	dialog: HTMLDialogElement,
	event: MouseEvent,
): boolean {
	if (event.target !== dialog) return false;
	const rect = dialog.getBoundingClientRect();
	const dentro =
		rect.top <= event.clientY &&
		event.clientY <= rect.top + rect.height &&
		rect.left <= event.clientX &&
		event.clientX <= rect.left + rect.width;
	return !dentro;
}

/** Felicitación animada una vez por año y usuario cuando hoy es su cumpleaños. */
export function SaludoCumpleanos({
	fiestasCerrado = false,
}: {
	fiestasCerrado?: boolean;
}) {
	const usuario = useAuthStore((state) => state.usuario);
	const perfil = usePerfilQuery();
	const preferencias = usePreferenciasQuery();
	const ref = useRef<HTMLDialogElement>(null);

	const [hoy] = useState(() => new Date());
	const [habiaFiestasPendiente] = useState(() => saludoFiestasPendiente(hoy));
	const [visible, setVisible] = useState(false);

	const cumple = useMemo(() => {
		if (!usuario) return null;
		const resultado = cumpleanosDeHoy(perfil.data?.fechaNacimiento, hoy);
		if (!resultado) return null;
		return {
			...resultado,
			clave: `saludo-cumpleanos-${usuario.id}-${resultado.anio}`,
		};
	}, [usuario, perfil.data?.fechaNacimiento, hoy]);

	const esperarFiestas = useMemo(() => {
		if (!habiaFiestasPendiente || fiestasCerrado) return false;
		if (preferencias.isPending) return true;
		return (
			Boolean(preferencias.data?.decoracionNavidena) && esTemporadaNavidena(hoy)
		);
	}, [
		habiaFiestasPendiente,
		fiestasCerrado,
		preferencias.isPending,
		preferencias.data?.decoracionNavidena,
		hoy,
	]);

	useEffect(() => {
		if (!cumple || esperarFiestas) return;
		if (visible || leerYaSaludado(cumple.clave)) return;
		if (document.querySelector("dialog[open]")) return;
		marcarSaludado(cumple.clave);
		setVisible(true);
	}, [cumple, esperarFiestas, visible]);

	useEffect(() => {
		const dialog = ref.current;
		if (!visible || !dialog) return;

		dialog.setAttribute("closedby", "any");

		let limpiarFallback: (() => void) | undefined;
		if (!("closedBy" in HTMLDialogElement.prototype)) {
			const onClick = (event: MouseEvent) => {
				if (esClickFueraDelDialogo(dialog, event)) dialog.close();
			};
			dialog.addEventListener("click", onClick);
			limpiarFallback = () => dialog.removeEventListener("click", onClick);
		}

		if (!dialog.open) {
			dialog.showModal();
		}
		const temporizador = setTimeout(() => {
			if (dialog.open) dialog.close();
		}, 7000);

		return () => {
			clearTimeout(temporizador);
			limpiarFallback?.();
		};
	}, [visible]);

	if (!visible || !cumple) return null;

	const cerrar = () => ref.current?.close();
	const etiquetaAnios = cumple.edad === 1 ? "año" : "años";

	return (
		<dialog
			ref={ref}
			aria-labelledby="saludo-cumpleanos"
			onClose={() => setVisible(false)}
			className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-borde bg-superficie px-8 py-10 text-center text-tinta shadow-flotante backdrop:bg-zinc-950/50 backdrop:backdrop-blur-sm motion-reduce:animate-none!"
			style={{
				animation: "saludo-tarjeta 0.7s cubic-bezier(0.2, 0.9, 0.3, 1.2)",
			}}
		>
			<div className="mb-4 flex justify-center gap-3 text-4xl">
				{EMOJIS_CUMPLEANOS.map((emoji, i) => (
					<span
						key={emoji}
						aria-hidden
						className="inline-block motion-reduce:animate-none!"
						style={{
							animation: `saludo-flotar 2.4s ease-in-out ${i * 0.3}s infinite`,
						}}
					>
						{emoji}
					</span>
				))}
			</div>
			<h2
				id="saludo-cumpleanos"
				className="text-3xl font-bold tracking-tight text-indigo-400"
			>
				¡Feliz cumpleaños!
			</h2>
			<p className="mt-2 text-tinta-suave">
				Hoy cumples{" "}
				<strong className="font-semibold text-tinta">
					{cumple.edad} {etiquetaAnios}
				</strong>
				. ¡Que tengas un gran día!
			</p>
			<button
				type="button"
				// biome-ignore lint/a11y/noAutofocus: acción principal de un diálogo modal nativo
				autoFocus
				onClick={cerrar}
				className="mt-6 h-9 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
			>
				¡Gracias!
			</button>
		</dialog>
	);
}
