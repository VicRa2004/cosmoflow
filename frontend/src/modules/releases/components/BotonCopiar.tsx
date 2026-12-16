import { Check, Copy, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/core/utils/cn";

/**
 * Botón accesible para copiar texto al portapapeles.
 * La región `role="status"` va fuera del botón para que los lectores de pantalla la anuncien.
 */
export function BotonCopiar({
	texto,
	etiqueta,
	textoVisible,
	className,
}: {
	texto: string;
	etiqueta: string;
	textoVisible?: string;
	className?: string;
}) {
	const [estado, setEstado] = useState<"idle" | "ok" | "error">("idle");
	const [anuncio, setAnuncio] = useState("");
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const ultimoAnuncioRef = useRef("");

	useEffect(
		() => () => {
			if (timerRef.current) clearTimeout(timerRef.current);
		},
		[],
	);

	const anunciar = (mensaje: string) => {
		const textoUnico =
			mensaje === ultimoAnuncioRef.current ? `${mensaje}\u00A0` : mensaje;
		ultimoAnuncioRef.current = mensaje;
		setAnuncio("");
		requestAnimationFrame(() => setAnuncio(textoUnico));
	};

	const copiar = async () => {
		if (timerRef.current) clearTimeout(timerRef.current);
		try {
			await navigator.clipboard.writeText(texto);
			setEstado("ok");
			anunciar("Copiado");
		} catch {
			setEstado("error");
			anunciar("No se pudo copiar");
		}
		timerRef.current = setTimeout(() => {
			setEstado("idle");
			setAnuncio("");
		}, 2000);
	};

	return (
		<span className="inline-flex items-center gap-1.5">
			<button
				type="button"
				onClick={copiar}
				aria-label={textoVisible ? undefined : etiqueta}
				title={etiqueta}
				data-copied={estado === "ok" ? "" : undefined}
				data-failed={estado === "error" ? "" : undefined}
				className={cn(
					"inline-flex min-h-7 min-w-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-borde bg-superficie px-2 text-xs text-tinta-suave transition-colors hover:border-borde-fuerte hover:bg-elevada hover:text-tinta focus-visible:outline-2 focus-visible:outline-indigo-500",
					estado === "ok" && "border-emerald-700/60 text-emerald-400",
					estado === "error" && "border-rose-700/60 text-rose-400",
					className,
				)}
			>
				{estado === "ok" ? (
					<Check aria-hidden className="h-3.5 w-3.5 shrink-0" />
				) : estado === "error" ? (
					<X aria-hidden className="h-3.5 w-3.5 shrink-0" />
				) : (
					<Copy aria-hidden className="h-3.5 w-3.5 shrink-0" />
				)}
				{textoVisible && (
					<span>{estado === "ok" ? "Copiado" : textoVisible}</span>
				)}
			</button>
			<span role="status" className="sr-only">
				{anuncio}
			</span>
		</span>
	);
}
