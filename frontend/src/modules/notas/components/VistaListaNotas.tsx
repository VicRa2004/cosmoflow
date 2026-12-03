import { MoreHorizontal } from "lucide-react";
import type { MouseEvent } from "react";
import { cn } from "@/core/utils/cn";
import type { CarpetaDto, NotaIndiceDto } from "../api/notasApi";
import type { ContextoNotaSearch } from "../schemas/notaSchemas";
import {
	contarElementosCarpeta,
	etiquetaElementos,
	type OrdenNotas,
} from "../utils/arbolCarpetas";
import { formatearFechaNota } from "../utils/vistaNotas";
import { arrastrar, type PropsSoltable, resaltada } from "./arrastre";
import { FilaNota } from "./FilaNota";
import { IconoCarpeta } from "./IconoCarpeta";

export interface VistaNotasProps {
	carpetas: CarpetaDto[];
	notas: NotaIndiceDto[];
	todasCarpetas: CarpetaDto[];
	todasNotas: NotaIndiceDto[];
	searchNota: ContextoNotaSearch;
	orden?: OrdenNotas;
	editable: boolean;
	destino?: number | "raiz";
	soltable: (id: number | null) => PropsSoltable;
	onSeleccionar: (carpetaId?: number) => void;
	onAbrirMenuCarpeta: (carpeta: CarpetaDto | null) => (e: MouseEvent) => void;
	onAbrirMenuNota: (nota: NotaIndiceDto) => (e: MouseEvent) => void;
	onDuplicarNota?: (nota: NotaIndiceDto) => void;
	onFijarNota?: (nota: NotaIndiceDto) => void;
}

/** Vista en lista de filas con nombre, conteo y fecha de modificación o creación. */
export function VistaListaNotas({
	carpetas,
	notas,
	todasCarpetas,
	todasNotas,
	searchNota,
	orden,
	editable,
	destino,
	soltable,
	onSeleccionar,
	onAbrirMenuCarpeta,
	onAbrirMenuNota,
	onDuplicarNota,
	onFijarNota,
}: VistaNotasProps) {
	const etiquetaFecha = orden === "creada" ? "Creada" : "Modificada";

	return (
		<div className="overflow-hidden rounded-lg border border-borde bg-superficie">
			<div className="flex h-9 items-center justify-between border-b border-borde bg-elevada/50 px-4 text-xs font-medium text-tinta-tenue">
				<span>Nombre</span>
				<span className="hidden w-24 text-right sm:inline">
					{etiquetaFecha}
				</span>
			</div>
			<div className="divide-y divide-borde">
				{carpetas.map((carpeta) => {
					const fecha = formatearFechaNota(
						orden === "creada" ? carpeta.createdAt : carpeta.updatedAt,
					);
					const elementos = contarElementosCarpeta(
						carpeta.id,
						todasCarpetas,
						todasNotas,
					);
					return (
						// biome-ignore lint/a11y/noStaticElementInteractions: el contenedor solo gestiona drop y clic derecho; la acción vive en el botón
						<div
							key={carpeta.id}
							onContextMenu={onAbrirMenuCarpeta(carpeta)}
							{...soltable(carpeta.id)}
							className={cn(
								"group/carpeta flex h-11 w-full items-center gap-2 px-4 hover:bg-elevada/60",
								destino === carpeta.id && resaltada,
							)}
						>
							<button
								type="button"
								draggable={editable}
								onDragStart={
									editable
										? arrastrar({ tipo: "carpeta", id: carpeta.id })
										: undefined
								}
								onClick={() => onSeleccionar(carpeta.id)}
								className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left"
							>
								<span
									className="flex shrink-0 items-center"
									style={carpeta.color ? { color: carpeta.color } : undefined}
								>
									<IconoCarpeta
										icono={carpeta.icono}
										className={cn("h-4 w-4", carpeta.color && "text-current")}
									/>
								</span>
								<span className="truncate text-sm font-medium text-tinta">
									{carpeta.nombre}
								</span>
							</button>
							<span className="hidden shrink-0 text-xs text-tinta-tenue tabular-nums md:inline">
								{etiquetaElementos(elementos)}
							</span>
							<button
								type="button"
								onClick={onAbrirMenuCarpeta(carpeta)}
								aria-label={`Acciones de ${carpeta.nombre}`}
								title="Más acciones"
								className="rounded p-1 text-tinta-tenue opacity-0 transition-opacity hover:bg-superficie hover:text-tinta group-focus-within/carpeta:opacity-100 group-hover/carpeta:opacity-100 [@media(hover:none)]:opacity-100"
							>
								<MoreHorizontal className="h-3.5 w-3.5" />
							</button>
							{fecha && (
								<span className="hidden w-24 shrink-0 text-right text-xs text-tinta-tenue tabular-nums sm:inline">
									{fecha}
								</span>
							)}
						</div>
					);
				})}
				{notas.map((nota) => (
					<FilaNota
						key={nota.id}
						nota={nota}
						search={searchNota}
						arrastrable={editable}
						fecha={orden === "creada" ? nota.createdAt : nota.updatedAt}
						onDuplicar={onDuplicarNota}
						onFijar={onFijarNota}
						onContextMenu={onAbrirMenuNota(nota)}
						onAbrirMenu={onAbrirMenuNota(nota)}
					/>
				))}
			</div>
		</div>
	);
}
