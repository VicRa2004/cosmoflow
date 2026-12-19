import { type CSSProperties, useEffect, useRef, useState } from "react";
import { esTemporadaNavidena, fiestaDeHoy } from "@/core/navidad";
import { usePreferenciasQuery } from "@/modules/configuracion/hooks/usePreferencias";

/** Temporada y preferencia activa (se puede apagar en /configuracion). */
export function useDecoracionNavidena() {
	const { data } = usePreferenciasQuery();
	return Boolean(data?.decoracionNavidena) && esTemporadaNavidena(new Date());
}

const COLORES_LUCES = ["#ef4444", "#22c55e", "#facc15", "#3b82f6", "#ec4899"];

// Copos fijos al cargar el módulo: no cambian en cada render.
const COPOS = Array.from({ length: 45 }, () => ({
	izquierda: Math.random() * 100,
	tamano: 3 + Math.random() * 5,
	duracion: 9 + Math.random() * 12,
	retraso: -Math.random() * 20,
	deriva: `${Math.random() * 80 - 40}px`,
	opacidad: 0.4 + Math.random() * 0.5,
}));

function Nieve() {
	return (
		<div
			aria-hidden
			className="pointer-events-none fixed inset-0 z-50 overflow-hidden motion-reduce:hidden"
		>
			{COPOS.map((c, i) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: lista fija
					key={i}
					className="absolute -top-2 rounded-full bg-sky-200 shadow-[0_0_4px_rgb(186_230_253/0.9)] dark:bg-white"
					style={
						{
							left: `${c.izquierda}%`,
							width: c.tamano,
							height: c.tamano,
							opacity: c.opacidad,
							"--deriva": c.deriva,
							animation: `nieve-caer ${c.duracion}s linear ${c.retraso}s infinite`,
						} as CSSProperties
					}
				/>
			))}
		</div>
	);
}

/** Guirnalda colgante: cada tramo es un arco de cable con su bombilla. */
function Luces() {
	return (
		<div
			aria-hidden
			className="pointer-events-none fixed inset-x-0 top-0 z-50 flex h-5 overflow-hidden"
		>
			{Array.from({ length: 60 }, (_, i) => {
				const color = COLORES_LUCES[i % COLORES_LUCES.length];
				return (
					<svg
						// biome-ignore lint/suspicious/noArrayIndexKey: lista fija
						key={i}
						aria-hidden
						viewBox="0 0 48 20"
						className="h-5 w-12 shrink-0"
					>
						<path
							d="M0 1 Q24 12 48 1"
							fill="none"
							stroke="currentColor"
							strokeWidth="1"
							className="text-tinta-tenue"
						/>
						<rect x="22" y="6" width="4" height="3" rx="1" fill="#52525b" />
						<ellipse
							cx="24"
							cy="13"
							rx="3.2"
							ry="4.5"
							fill={color}
							className="motion-reduce:animate-none!"
							style={{
								filter: `drop-shadow(0 0 3px ${color})`,
								animation: `luz-brillar 1.6s ease-in-out ${(i % 3) * 0.5}s infinite`,
							}}
						/>
					</svg>
				);
			})}
		</div>
	);
}

/** Indica si hoy corresponde saludo de fiestas y aún no se mostró en este navegador. */
export function saludoFiestasPendiente(fecha: Date): boolean {
	const hoy = fiestaDeHoy(fecha);
	if (!hoy) return false;
	try {
		return !localStorage.getItem(`saludo-fiestas-${hoy.clave}`);
	} catch {
		return true;
	}
}

/** «¡Felices fiestas!» la primera vez que entra en Navidad o Año Nuevo. */
function SaludoFiestas({ onCerrado }: { onCerrado?: () => void }) {
	const ref = useRef<HTMLDialogElement>(null);
	const [fiesta] = useState(() => {
		const hoy = fiestaDeHoy(new Date());
		if (!hoy) return null;
		const clave = `saludo-fiestas-${hoy.clave}`;
		try {
			if (localStorage.getItem(clave)) return null;
			localStorage.setItem(clave, "1");
		} catch {
			// sin localStorage: saluda en cada entrada
		}
		return hoy;
	});

	useEffect(() => {
		if (!fiesta) return;
		ref.current?.showModal();
		const t = setTimeout(() => ref.current?.close(), 7000);
		return () => clearTimeout(t);
	}, [fiesta]);

	if (!fiesta) return null;
	const cerrar = () => ref.current?.close();
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: el equivalente de teclado es Esc, nativo de <dialog>
		<dialog
			ref={ref}
			aria-labelledby="saludo-fiestas"
			onClose={onCerrado}
			onClick={(e) => e.target === ref.current && cerrar()}
			className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-borde bg-superficie px-8 py-10 text-center text-tinta shadow-flotante backdrop:bg-zinc-950/50 backdrop:backdrop-blur-sm motion-reduce:animate-none!"
			style={{
				animation: "saludo-tarjeta 0.7s cubic-bezier(0.2, 0.9, 0.3, 1.2)",
			}}
		>
			<div className="mb-4 flex justify-center gap-3 text-4xl">
				{["🎄", "✨", "🎁"].map((emoji, i) => (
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
				id="saludo-fiestas"
				className="text-4xl font-bold tracking-tight text-rose-400"
			>
				¡Felices fiestas!
			</h2>
			<p className="mt-2 text-tinta-suave">{fiesta.mensaje} 🥂</p>
			<button
				type="button"
				onClick={cerrar}
				className="mt-6 h-9 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
			>
				Gracias
			</button>
		</dialog>
	);
}

/** Nieve, luces y saludo; solo en temporada y si la preferencia está activa. */
export function DecoracionNavidena({
	onSaludoCerrado,
}: {
	onSaludoCerrado?: () => void;
}) {
	if (!useDecoracionNavidena()) return null;
	return (
		<>
			<Luces />
			<Nieve />
			<SaludoFiestas onCerrado={onSaludoCerrado} />
		</>
	);
}

/** Gorro de Papá Noel para colgar sobre un avatar (el padre debe ser `relative`). */
export function GorroNavideno() {
	return (
		<svg
			aria-hidden
			viewBox="0 0 32 28"
			className="pointer-events-none absolute -top-3 -left-2 size-6 -rotate-[20deg] drop-shadow"
		>
			<path d="M4 22 C8 8 18 2 26 6 C24 10 24 14 25 20 Z" fill="#dc2626" />
			<circle cx="27" cy="21" r="3.2" fill="#fff" />
			<rect x="2" y="19" width="22" height="6" rx="3" fill="#fff" />
		</svg>
	);
}
