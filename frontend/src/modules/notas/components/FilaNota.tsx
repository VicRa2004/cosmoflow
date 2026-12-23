import { Link } from "@tanstack/react-router";
import { Copy, FileText, Lock, MoreHorizontal, Pin } from "lucide-react";
import type { MouseEvent } from "react";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { cn } from "@/core/utils/cn";
import type { NotaIndiceDto } from "../api/notasApi";
import type { ContextoNotaSearch } from "../schemas/notaSchemas";
import { formatearFechaNota } from "../utils/vistaNotas";
import { arrastrar } from "./arrastre";

interface FilaNotaProps {
	nota: NotaIndiceDto;
	search: ContextoNotaSearch;
	arrastrable?: boolean;
	fecha?: string;
	onDuplicar?: (nota: NotaIndiceDto) => void;
	onFijar?: (nota: NotaIndiceDto) => void;
	onContextMenu?: (e: MouseEvent) => void;
	onAbrirMenu?: (e: MouseEvent) => void;
}

/** Fila de nota para la vista de lista y resultados agrupados. */
export function FilaNota({
	nota,
	search,
	arrastrable = false,
	fecha,
	onDuplicar,
	onFijar,
	onContextMenu,
	onAbrirMenu,
}: FilaNotaProps) {
	const fechaTexto = formatearFechaNota(fecha);
	const tieneAcciones = Boolean(onFijar || onDuplicar || onAbrirMenu);

	return (
		<div className="group/nota flex h-11 w-full items-center gap-2 px-4 text-sm text-tinta hover:bg-elevada/60">
			<Link
				to="/notas/$id"
				params={{ id: String(nota.id) }}
				search={search}
				draggable={arrastrable}
				onDragStart={
					arrastrable ? arrastrar({ tipo: "nota", id: nota.id }) : undefined
				}
				onContextMenu={onContextMenu}
				className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left"
			>
				{nota.color ? (
					<PuntoColor color={nota.color} />
				) : (
					<FileText className="h-4 w-4 shrink-0 text-tinta-tenue" />
				)}
				{nota.isFijada && (
					<Pin
						aria-label="Fijada"
						className="h-3.5 w-3.5 shrink-0 text-indigo-400"
					/>
				)}
				{nota.isCifrada && (
					<Lock
						aria-label="Cifrada"
						className="h-3.5 w-3.5 shrink-0 text-tinta-tenue"
					/>
				)}
				<span className="truncate font-normal text-tinta">{nota.titulo}</span>
			</Link>
			{tieneAcciones && (
				<div
					className={cn(
						"flex shrink-0 items-center gap-0.5 transition-opacity",
						nota.isFijada
							? "opacity-100"
							: "opacity-0 group-focus-within/nota:opacity-100 group-hover/nota:opacity-100 [@media(hover:none)]:opacity-100",
					)}
				>
					{onFijar && (
						<button
							type="button"
							onClick={() => onFijar(nota)}
							aria-label={nota.isFijada ? "Desfijar nota" : "Fijar nota"}
							title={nota.isFijada ? "Desfijar" : "Fijar"}
							className={cn(
								"rounded p-1 text-tinta-tenue hover:bg-superficie hover:text-tinta",
								nota.isFijada && "text-indigo-400",
							)}
						>
							<Pin className="h-3.5 w-3.5" />
						</button>
					)}
					{onDuplicar && (
						<button
							type="button"
							onClick={() => onDuplicar(nota)}
							aria-label="Duplicar nota"
							title="Duplicar"
							className="rounded p-1 text-tinta-tenue hover:bg-superficie hover:text-tinta"
						>
							<Copy className="h-3.5 w-3.5" />
						</button>
					)}
					{onAbrirMenu && (
						<button
							type="button"
							onClick={onAbrirMenu}
							aria-label="Más acciones"
							title="Más acciones"
							className="rounded p-1 text-tinta-tenue hover:bg-superficie hover:text-tinta"
						>
							<MoreHorizontal className="h-3.5 w-3.5" />
						</button>
					)}
				</div>
			)}
			{fechaTexto && (
				<span className="hidden w-24 shrink-0 text-right text-xs text-tinta-tenue tabular-nums sm:inline">
					{fechaTexto}
				</span>
			)}
		</div>
	);
}
