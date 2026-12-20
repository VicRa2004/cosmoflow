import { Avatar } from "@/core/components/ui/Avatar";
import { cn } from "@/core/utils/cn";
import type { MencionableComentario } from "../utils/mencionesComentario";

interface MenuMencionesComentarioProps {
	sugerencias: MencionableComentario[];
	indiceActivo: number;
	onSeleccionar: (miembro: MencionableComentario) => void;
	onHover: (indice: number) => void;
}

/** Listbox flotante de autocompletado de menciones `@` para comentarios. */
export function MenuMencionesComentario({
	sugerencias,
	indiceActivo,
	onSeleccionar,
	onHover,
}: MenuMencionesComentarioProps) {
	return (
		<div
			role="listbox"
			aria-label="Etiquetar miembro"
			className="absolute bottom-full left-0 z-30 mb-1.5 w-full max-w-xs overflow-hidden rounded-lg border border-borde bg-superficie py-1 shadow-flotante"
		>
			<p className="px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-tinta-tenue">
				Etiquetar persona
			</p>
			{sugerencias.map((miembro, idx) => {
				const activo = idx === indiceActivo;
				return (
					<button
						key={miembro.id}
						type="button"
						role="option"
						aria-selected={activo}
						onMouseDown={(e) => {
							e.preventDefault();
							onSeleccionar(miembro);
						}}
						onMouseEnter={() => onHover(idx)}
						className={cn(
							"flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm transition-colors",
							activo
								? "bg-elevada text-tinta"
								: "text-tinta-suave hover:bg-elevada/60",
						)}
					>
						<Avatar nombre={miembro.nombre} className="size-6 text-[11px]" />
						<span className="min-w-0 flex-1">
							<span className="block truncate font-medium text-tinta">
								{miembro.nombre}
							</span>
							{miembro.email && (
								<span className="block truncate text-xs text-tinta-tenue">
									{miembro.email}
								</span>
							)}
						</span>
					</button>
				);
			})}
		</div>
	);
}
