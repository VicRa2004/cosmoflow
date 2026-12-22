import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/core/components/ui/Button";
import { type AmbitoWikilinks, ContenidoMarkdown } from "./ContenidoMarkdown";

interface PaginaLecturaProps {
	onVolver: () => void;
	/** Botones de la cabecera (editar, mover, eliminar…). */
	acciones?: ReactNode;
	titulo: string;
	/** Propiedades bajo el título (estado, vencimiento, tags…). */
	detalles?: ReactNode;
	contenido: string;
	/** Dónde resolver los `[[wikilinks]]`; sin él, en las notas personales. */
	ambito?: AmbitoWikilinks;
	/** Tras el contenido (p. ej. los comentarios de una tarea). */
	pie?: ReactNode;
}

/** Lectura de una tarea o nota a página completa: el markdown renderizado y sus acciones. */
export function PaginaLectura({
	onVolver,
	acciones,
	titulo,
	detalles,
	contenido,
	ambito,
	pie,
}: PaginaLecturaProps) {
	return (
		<article className="mx-auto max-w-3xl space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<Button
					variant="ghost"
					size="sm"
					onClick={onVolver}
					className="-ml-2 px-2 sm:ml-0 sm:px-3"
				>
					<ArrowLeft className="h-4 w-4" />
					Volver
				</Button>
				<div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
					{acciones}
				</div>
			</div>
			<h1 className="text-2xl font-bold tracking-tight text-tinta sm:text-3xl">
				{titulo || "Sin título"}
			</h1>
			{detalles}
			<div className="border-t border-borde pt-6">
				{contenido.trim() ? (
					<ContenidoMarkdown ambito={ambito}>{contenido}</ContenidoMarkdown>
				) : (
					<p className="text-sm text-tinta-tenue">Sin contenido.</p>
				)}
			</div>
			{pie && <div className="border-t border-borde pt-6">{pie}</div>}
		</article>
	);
}
