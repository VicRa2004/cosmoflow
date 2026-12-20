import { useNavigate } from "@tanstack/react-router";
import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { cn } from "@/core/utils/cn";
import type { TareaDto } from "../api/tareasApi";
import { desplazarFechas, diasEntre } from "../utils/calendario";
import { formatearDia } from "./celdas";

type Extremo = "ambos" | "inicio" | "fin";
type Fechas = Pick<TareaDto, "fechaInicio" | "fechaVencimiento">;

export const ID_AYUDA_BARRA = "ayuda-barra-linea-tiempo";

/**
 * Barra de una tarea entre su inicio y su vencimiento, recortada al rango `dias`.
 * Se mueve arrastrándola y se estira por los bordes; con teclado, flechas (mover)
 * y Mayús+flechas (vencimiento). Un clic sin arrastrar abre la tarea.
 */
export function BarraLineaTiempo({
	tarea,
	dias,
	hoy,
	editable,
	onCambiar,
}: {
	tarea: TareaDto;
	dias: string[];
	hoy: string;
	editable: boolean;
	onCambiar: (tarea: TareaDto, fechas: Fechas) => void;
}) {
	const navigate = useNavigate();
	const [arrastre, setArrastre] = useState<{
		extremo: Extremo;
		x0: number;
		ancho: number;
		dias: number;
	} | null>(null);
	// El clic que llega al soltar un arrastre no debe abrir la tarea.
	const movida = useRef(false);

	const fechas = arrastre
		? desplazarFechas(tarea, arrastre.dias, arrastre.extremo)
		: tarea;
	const inicio = fechas?.fechaInicio ?? fechas?.fechaVencimiento;
	const fin = fechas?.fechaVencimiento ?? fechas?.fechaInicio;
	if (!inicio || !fin) return null;
	const desde = diasEntre(dias[0], inicio);
	const hasta = diasEntre(dias[0], fin);
	if (hasta < 0 || desde >= dias.length) return null;
	const col = Math.max(desde, 0);
	const colFin = Math.min(hasta, dias.length - 1);

	const empezar = (e: PointerEvent<HTMLElement>, extremo: Extremo) => {
		if (!editable || e.button !== 0) return;
		e.stopPropagation();
		const area = e.currentTarget.closest("[data-dias]");
		if (!area) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		movida.current = false;
		setArrastre({
			extremo,
			x0: e.clientX,
			ancho: area.clientWidth / dias.length,
			dias: 0,
		});
	};
	const terminar = () => {
		if (!arrastre) return;
		const nuevas =
			arrastre.dias !== 0 &&
			desplazarFechas(tarea, arrastre.dias, arrastre.extremo);
		setArrastre(null);
		if (nuevas) onCambiar(tarea, nuevas);
	};
	const teclas = (e: KeyboardEvent) => {
		const paso = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
		if (!editable || !paso) return;
		e.preventDefault();
		const nuevas = desplazarFechas(tarea, paso, e.shiftKey ? "fin" : "ambos");
		if (nuevas) onCambiar(tarea, nuevas);
	};
	const borde =
		"absolute inset-y-0 w-2 cursor-ew-resize rounded hover:bg-indigo-500/40";
	const completada = tarea.estado === "completada";

	return (
		<button
			type="button"
			aria-label={`${tarea.titulo}: ${formatearDia(inicio)} – ${formatearDia(fin)}`}
			aria-describedby={editable ? ID_AYUDA_BARRA : undefined}
			title={tarea.titulo}
			style={{ gridColumn: `${col + 1} / ${colFin + 2}` }}
			onPointerDown={(e) => empezar(e, "ambos")}
			onPointerMove={(e) => {
				if (!arrastre) return;
				const dx = e.clientX - arrastre.x0;
				if (Math.abs(dx) > 3) movida.current = true;
				const n = Math.round(dx / arrastre.ancho);
				if (n !== arrastre.dias) setArrastre({ ...arrastre, dias: n });
			}}
			onPointerUp={terminar}
			onPointerCancel={() => setArrastre(null)}
			onKeyDown={teclas}
			onClick={() => {
				if (movida.current) {
					movida.current = false;
					return;
				}
				navigate({ to: "/tareas/$id", params: { id: String(tarea.id) } });
			}}
			className={cn(
				"relative row-start-1 flex h-7 min-w-0 items-center gap-1.5 self-center rounded-md border border-borde-fuerte bg-elevada px-2 text-left text-xs text-tinta",
				"focus-visible:outline-2 focus-visible:outline-indigo-500",
				editable && "cursor-grab touch-none active:cursor-grabbing",
				arrastre && "z-10 border-indigo-500 shadow-flotante",
				desde < 0 && "rounded-l-none border-l-0",
				hasta >= dias.length && "rounded-r-none border-r-0",
				!completada && fin < hoy && "text-rose-400",
				completada && "text-tinta-tenue line-through",
			)}
		>
			{editable && desde >= 0 && (
				<span
					aria-hidden
					className={cn(borde, "left-0")}
					onPointerDown={(e) => empezar(e, "inicio")}
				/>
			)}
			<PuntoColor color={tarea.color} className="h-2 w-2" />
			<span className="truncate">{tarea.titulo}</span>
			{editable && hasta < dias.length && (
				<span
					aria-hidden
					className={cn(borde, "right-0")}
					onPointerDown={(e) => empezar(e, "fin")}
				/>
			)}
		</button>
	);
}
