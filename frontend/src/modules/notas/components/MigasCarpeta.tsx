import { ChevronRight } from "lucide-react";
import { Fragment, type MouseEvent } from "react";
import { cn } from "@/core/utils/cn";
import type { CarpetaDto } from "../api/notasApi";
import { type PropsSoltable, resaltada } from "./arrastre";

const miga =
	"rounded-md px-1.5 py-0.5 text-tinta-tenue hover:bg-elevada hover:text-tinta aria-[current=page]:text-tinta aria-[current=page]:font-medium";

function resumenContenido(carpetas: number, notas: number): string {
	const partes: string[] = [];
	if (carpetas > 0) {
		partes.push(carpetas === 1 ? "1 carpeta" : `${carpetas} carpetas`);
	}
	if (notas > 0) {
		partes.push(notas === 1 ? "1 nota" : `${notas} notas`);
	}
	return partes.join(" · ");
}

interface MigasCarpetaProps {
	migas: CarpetaDto[];
	actual: CarpetaDto | null;
	totalCarpetas: number;
	totalNotas: number;
	destino?: number | "raiz";
	soltable: (id: number | null) => PropsSoltable;
	onSeleccionar: (carpetaId?: number) => void;
	onAbrirMenu: (carpeta: CarpetaDto | null) => (e: MouseEvent) => void;
}

/** Migas de navegación con soporte de soltar elementos y resumen de contenido. */
export function MigasCarpeta({
	migas,
	actual,
	totalCarpetas,
	totalNotas,
	destino,
	soltable,
	onSeleccionar,
	onAbrirMenu,
}: MigasCarpetaProps) {
	const resumen = resumenContenido(totalCarpetas, totalNotas);

	return (
		<div className="flex flex-wrap items-center justify-between gap-2">
			<nav
				aria-label="Ruta de la carpeta"
				className="flex flex-wrap items-center gap-0.5 text-sm"
			>
				<button
					type="button"
					onClick={() => onSeleccionar(undefined)}
					onContextMenu={onAbrirMenu(null)}
					aria-current={actual ? undefined : "page"}
					{...soltable(null)}
					className={cn(miga, destino === "raiz" && resaltada)}
				>
					Raíz
				</button>
				{migas.map((carpeta) => (
					<Fragment key={carpeta.id}>
						<ChevronRight className="h-3.5 w-3.5 text-tinta-tenue" />
						<button
							type="button"
							onClick={() => onSeleccionar(carpeta.id)}
							onContextMenu={onAbrirMenu(carpeta)}
							aria-current={carpeta === actual ? "page" : undefined}
							{...soltable(carpeta.id)}
							className={cn(miga, destino === carpeta.id && resaltada)}
						>
							{carpeta.nombre}
						</button>
					</Fragment>
				))}
			</nav>
			{resumen && (
				<span className="text-xs text-tinta-tenue tabular-nums">{resumen}</span>
			)}
		</div>
	);
}
