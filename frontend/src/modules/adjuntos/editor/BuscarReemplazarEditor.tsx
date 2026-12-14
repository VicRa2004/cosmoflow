import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import {
	CaseSensitive,
	ChevronDown,
	ChevronUp,
	Replace,
	ReplaceAll,
	X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/core/utils/cn";
import {
	actualizarBusqueda,
	reemplazarActual,
	reemplazarTodas,
} from "./pluginBusqueda";

interface BuscarReemplazarEditorProps {
	abierto: boolean;
	consultaInicial?: string;
	obtenerCtx: () => Ctx | null;
	onTocar: () => void;
	onCerrar: () => void;
}

/** Barra flotante compacta para buscar y reemplazar dentro del editor markdown. */
export function BuscarReemplazarEditor({
	abierto,
	consultaInicial,
	obtenerCtx,
	onTocar,
	onCerrar,
}: BuscarReemplazarEditorProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [consulta, setConsulta] = useState("");
	const [reemplazo, setReemplazo] = useState("");
	const [mayusculas, setMayusculas] = useState(false);
	const [total, setTotal] = useState(0);
	const [indice, setIndice] = useState(0);

	const sincronizar = (
		texto: string,
		distinguir: boolean,
		pos: number,
		enfocar = true,
	) => {
		const ctx = obtenerCtx();
		if (!ctx) return;
		const est = actualizarBusqueda(
			ctx.get(editorViewCtx),
			{ consulta: texto, mayusculas: distinguir, indice: pos },
			enfocar,
		);
		setTotal(est.coincidencias.length);
		setIndice(est.indice);
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: solo sincroniza al abrir/cerrar el panel
	useEffect(() => {
		if (!abierto) {
			sincronizar("", false, 0, false);
			return;
		}
		const inicial = consultaInicial ?? consulta;
		if (consultaInicial) setConsulta(consultaInicial);
		sincronizar(inicial, mayusculas, 0, Boolean(inicial));
		requestAnimationFrame(() => {
			inputRef.current?.focus();
			inputRef.current?.select();
		});
	}, [abierto, consultaInicial]);

	if (!abierto) return null;

	const cerrar = () => {
		sincronizar("", false, 0, false);
		onCerrar();
		obtenerCtx()?.get(editorViewCtx).focus();
	};

	const mover = (delta: number) => {
		if (total === 0) return;
		sincronizar(consulta, mayusculas, indice + delta, true);
	};

	const handleReemplazar = () => {
		const ctx = obtenerCtx();
		if (!ctx || total === 0) return;
		onTocar();
		const est = reemplazarActual(ctx.get(editorViewCtx), reemplazo);
		setTotal(est.coincidencias.length);
		setIndice(est.indice);
	};

	const handleReemplazarTodas = () => {
		const ctx = obtenerCtx();
		if (!ctx || total === 0) return;
		onTocar();
		const n = reemplazarTodas(ctx.get(editorViewCtx), reemplazo);
		setTotal(0);
		setIndice(0);
		if (n > 0) {
			toast.success(
				n === 1
					? "1 coincidencia reemplazada"
					: `${n} coincidencias reemplazadas`,
			);
		}
	};

	return (
		<search
			aria-label="Buscar y reemplazar en la nota"
			onKeyDown={(e) => {
				if (e.key === "Escape") {
					e.preventDefault();
					cerrar();
				}
			}}
			className="sticky top-16 z-30 ml-auto mb-3 w-full max-w-md rounded-lg border border-borde bg-superficie p-2.5 shadow-flotante"
		>
			<div className="flex items-center gap-1.5">
				<input
					ref={inputRef}
					type="search"
					value={consulta}
					onChange={(e) => {
						const v = e.target.value;
						setConsulta(v);
						sincronizar(v, mayusculas, 0, true);
					}}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							mover(e.shiftKey ? -1 : 1);
						}
					}}
					placeholder="Buscar en la nota…"
					aria-label="Buscar"
					className="h-8 min-w-0 flex-1 rounded-md border border-borde bg-fondo px-2.5 text-sm text-tinta placeholder:text-tinta-tenue focus:border-indigo-500 focus:outline-none"
				/>
				<button
					type="button"
					title="Distinguir mayúsculas y minúsculas"
					aria-label="Distinguir mayúsculas y minúsculas"
					aria-pressed={mayusculas}
					onClick={() => {
						const nuevo = !mayusculas;
						setMayusculas(nuevo);
						sincronizar(consulta, nuevo, 0, true);
					}}
					className={cn(
						"flex size-8 shrink-0 items-center justify-center rounded-md border border-borde text-tinta-suave transition-colors hover:bg-elevada hover:text-tinta",
						mayusculas &&
							"border-indigo-500/60 bg-indigo-950/60 text-indigo-300",
					)}
				>
					<CaseSensitive aria-hidden className="size-4" />
				</button>
				<span className="min-w-11 text-center text-xs tabular-nums text-tinta-tenue">
					{total > 0 ? `${indice + 1}/${total}` : "0/0"}
				</span>
				<button
					type="button"
					title="Anterior (Shift+Enter)"
					aria-label="Coincidencia anterior"
					disabled={total === 0}
					onClick={() => mover(-1)}
					className="flex size-8 shrink-0 items-center justify-center rounded-md text-tinta-suave hover:bg-elevada hover:text-tinta disabled:opacity-40"
				>
					<ChevronUp aria-hidden className="size-4" />
				</button>
				<button
					type="button"
					title="Siguiente (Enter)"
					aria-label="Coincidencia siguiente"
					disabled={total === 0}
					onClick={() => mover(1)}
					className="flex size-8 shrink-0 items-center justify-center rounded-md text-tinta-suave hover:bg-elevada hover:text-tinta disabled:opacity-40"
				>
					<ChevronDown aria-hidden className="size-4" />
				</button>
				<button
					type="button"
					title="Cerrar (Esc)"
					aria-label="Cerrar búsqueda"
					onClick={cerrar}
					className="flex size-8 shrink-0 items-center justify-center rounded-md text-tinta-tenue hover:bg-elevada hover:text-tinta"
				>
					<X aria-hidden className="size-4" />
				</button>
			</div>
			<div className="mt-2 flex flex-wrap items-center gap-1.5">
				<input
					type="text"
					value={reemplazo}
					onChange={(e) => setReemplazo(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							handleReemplazar();
						}
					}}
					placeholder="Reemplazar por…"
					aria-label="Reemplazar por"
					className="h-8 min-w-36 flex-1 rounded-md border border-borde bg-fondo px-2.5 text-sm text-tinta placeholder:text-tinta-tenue focus:border-indigo-500 focus:outline-none"
				/>
				<div className="flex shrink-0 items-center gap-1.5">
					<button
						type="button"
						title="Reemplazar esta coincidencia"
						disabled={total === 0}
						onClick={handleReemplazar}
						className="flex h-8 shrink-0 items-center gap-1 rounded-md border border-borde bg-superficie px-2 text-xs font-medium text-tinta-suave transition-colors hover:bg-elevada hover:text-tinta disabled:opacity-40"
					>
						<Replace aria-hidden className="size-3.5" />
						Reemplazar
					</button>
					<button
						type="button"
						title="Reemplazar todas las coincidencias"
						disabled={total === 0}
						onClick={handleReemplazarTodas}
						className="flex h-8 shrink-0 items-center gap-1 rounded-md border border-borde bg-superficie px-2 text-xs font-medium text-tinta-suave transition-colors hover:bg-elevada hover:text-tinta disabled:opacity-40"
					>
						<ReplaceAll aria-hidden className="size-3.5" />
						Todas
					</button>
				</div>
			</div>
		</search>
	);
}
