import { ListTree } from "lucide-react";
import { type ToggleEvent, useId, useRef } from "react";
import { Button } from "@/core/components/ui/Button";
import {
	ajustarAPantalla,
	colocarBajo,
} from "@/core/components/ui/popoverAnclado";
import type { EncabezadoNota } from "../utils/resumenNota";

interface IndiceNotaProps {
	encabezados: EncabezadoNota[];
	onIrA: (indice: number) => void;
}

/** Esquema desplegable de los encabezados de la nota para navegar secciones largas. */
export function IndiceNota({ encabezados, onIrA }: IndiceNotaProps) {
	const id = useId();
	const botonRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);

	if (encabezados.length < 2) return null;

	const nivelBase = Math.min(...encabezados.map((e) => e.nivel));

	return (
		<>
			<Button
				ref={botonRef}
				variant="ghost"
				size="sm"
				popoverTarget={id}
				aria-label="Índice de la nota"
				title="Índice de encabezados"
			>
				<ListTree className="h-4 w-4" />
			</Button>
			<div
				ref={panelRef}
				id={id}
				popover="auto"
				onBeforeToggle={(e: ToggleEvent<HTMLDivElement>) => {
					if (e.newState === "open" && botonRef.current) {
						colocarBajo(e.currentTarget, botonRef.current, "fin");
					}
				}}
				onToggle={(e: ToggleEvent<HTMLDivElement>) => {
					if (e.newState === "open" && botonRef.current) {
						ajustarAPantalla(e.currentTarget, botonRef.current);
					}
				}}
				className="inset-auto m-0 max-h-80 w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-borde bg-superficie p-1.5 text-tinta shadow-flotante"
			>
				<p className="px-2 py-1 text-xs font-medium text-tinta-tenue">
					Índice ({encabezados.length})
				</p>
				<nav aria-label="Encabezados de la nota" className="space-y-0.5">
					{encabezados.map((encabezado) => {
						const sangria = Math.min(encabezado.nivel - nivelBase, 4) * 12;
						return (
							<button
								key={`${encabezado.indice}-${encabezado.texto}`}
								type="button"
								style={{ paddingLeft: `${8 + sangria}px` }}
								onClick={() => {
									panelRef.current?.hidePopover();
									onIrA(encabezado.indice);
								}}
								className="flex h-8 w-full items-center rounded-md pr-2 text-left text-sm text-tinta-suave transition-colors hover:bg-elevada hover:text-tinta"
							>
								<span className="truncate">{encabezado.texto}</span>
							</button>
						);
					})}
				</nav>
			</div>
		</>
	);
}
