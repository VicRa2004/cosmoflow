import { ArrowLeft, Maximize2, Minimize2, Search } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/core/components/ui/Button";
import type { NotaDto } from "../api/notasApi";
import type { EstadoGuardado } from "../hooks/useAutoguardadoNota";
import type { EncabezadoNota, EstadisticasNota } from "../utils/resumenNota";
import { AccionesNota } from "./AccionesNota";
import { IndiceNota } from "./IndiceNota";

const TEXTO_ESTADO: Record<EstadoGuardado, string> = {
	guardado: "Guardado",
	pendiente: "Sin guardar",
	guardando: "Guardando…",
	error: "No se pudo guardar",
	invalido: "Falta el título",
};

interface BarraSuperiorNotaProps {
	inicial?: NotaDto;
	ruta: string[];
	estadisticas: EstadisticasNota;
	encabezados: EncabezadoNota[];
	estado: EstadoGuardado;
	anchoCompleto: boolean;
	botonCrear?: ReactNode;
	onVolver: () => void;
	onAlternarAncho: () => void;
	onAbrirBusqueda: () => void;
	onIrAEncabezado: (indice: number) => void;
	onEliminada: () => void;
	onRestaurada: (nota: NotaDto) => void;
}

/** Barra superior del editor de nota: navegación, ruta, métricas, índice y acciones. */
export function BarraSuperiorNota({
	inicial,
	ruta,
	estadisticas,
	encabezados,
	estado,
	anchoCompleto,
	botonCrear,
	onVolver,
	onAlternarAncho,
	onAbrirBusqueda,
	onIrAEncabezado,
	onEliminada,
	onRestaurada,
}: BarraSuperiorNotaProps) {
	const resumen =
		estadisticas.palabras >= 150
			? `${estadisticas.palabras} palabras · ~${estadisticas.minutosLectura} min`
			: `${estadisticas.palabras} palabras`;

	return (
		<div className="flex min-h-9 items-center justify-between gap-2">
			<div className="flex min-w-0 items-center gap-2">
				<Button variant="ghost" size="sm" onClick={onVolver}>
					<ArrowLeft className="h-4 w-4" />
					Volver
				</Button>
				{ruta.length > 0 && (
					<p className="truncate text-sm text-tinta-tenue">
						{ruta.join(" › ")}
					</p>
				)}
			</div>
			<div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
				<output
					title={`${estadisticas.palabras} palabras · ${estadisticas.caracteres} caracteres`}
					className="hidden pr-1 text-xs tabular-nums text-tinta-tenue sm:block"
				>
					{resumen}
				</output>
				<IndiceNota encabezados={encabezados} onIrA={onIrAEncabezado} />
				<Button
					variant="ghost"
					size="sm"
					aria-label="Buscar y reemplazar"
					title="Buscar y reemplazar (Ctrl+H)"
					onClick={onAbrirBusqueda}
				>
					<Search className="h-4 w-4" />
				</Button>
				<Button
					variant="ghost"
					size="sm"
					aria-label={anchoCompleto ? "Ancho normal" : "Ancho completo"}
					title={anchoCompleto ? "Ancho normal" : "Ancho completo"}
					onClick={onAlternarAncho}
					className="hidden lg:inline-flex"
				>
					{anchoCompleto ? (
						<Minimize2 className="h-4 w-4" />
					) : (
						<Maximize2 className="h-4 w-4" />
					)}
				</Button>
				{inicial ? (
					<>
						<output
							aria-live="polite"
							className={
								estado === "error" || estado === "invalido"
									? "px-1 text-xs text-rose-400"
									: "px-1 text-xs text-tinta-tenue"
							}
						>
							{TEXTO_ESTADO[estado]}
						</output>
						<AccionesNota
							nota={inicial}
							onEliminada={onEliminada}
							onRestaurada={onRestaurada}
						/>
					</>
				) : (
					botonCrear
				)}
			</div>
		</div>
	);
}
