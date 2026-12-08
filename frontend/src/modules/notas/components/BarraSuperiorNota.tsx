import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/core/components/ui/Button";
import type { NotaDto } from "../api/notasApi";
import type { EstadoGuardado } from "../hooks/useAutoguardadoNota";
import { AccionesNota } from "./AccionesNota";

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
	palabras: number;
	estado: EstadoGuardado;
	botonCrear?: ReactNode;
	onVolver: () => void;
	onEliminada: () => void;
	onRestaurada: (nota: NotaDto) => void;
}

/** Barra superior del editor de nota: navegación, ruta, palabras y estado/acciones. */
export function BarraSuperiorNota({
	inicial,
	ruta,
	palabras,
	estado,
	botonCrear,
	onVolver,
	onEliminada,
	onRestaurada,
}: BarraSuperiorNotaProps) {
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
			<div className="flex shrink-0 items-center gap-3">
				<output className="hidden text-xs text-tinta-tenue sm:block">
					{palabras} palabras
				</output>
				{inicial ? (
					<>
						<output
							aria-live="polite"
							className={
								estado === "error" || estado === "invalido"
									? "text-xs text-red-500"
									: "text-xs text-tinta-tenue"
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
