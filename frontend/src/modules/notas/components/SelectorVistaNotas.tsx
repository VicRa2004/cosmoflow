import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/core/utils/cn";
import type { VistaNotas } from "../utils/vistaNotas";

interface SelectorVistaNotasProps {
	vista: VistaNotas;
	onChange: (vista: VistaNotas) => void;
}

const OPCIONES: {
	valor: VistaNotas;
	etiqueta: string;
	titulo: string;
	icono: typeof LayoutGrid;
}[] = [
	{
		valor: "carpetas",
		etiqueta: "Carpetas",
		titulo: "Vista de carpetas",
		icono: LayoutGrid,
	},
	{
		valor: "lista",
		etiqueta: "Lista",
		titulo: "Vista de lista",
		icono: List,
	},
];

/** Control segmentado para alternar entre vista de carpetas y vista de lista. */
export function SelectorVistaNotas({
	vista,
	onChange,
}: SelectorVistaNotasProps) {
	return (
		<fieldset
			aria-label="Cambiar vista"
			className="inline-flex h-9 items-center rounded-md border border-borde bg-superficie p-0.5"
		>
			{OPCIONES.map(({ valor, etiqueta, titulo, icono: Icono }) => {
				const activa = vista === valor;
				return (
					<button
						key={valor}
						type="button"
						aria-pressed={activa}
						aria-label={titulo}
						title={titulo}
						onClick={() => onChange(valor)}
						className={cn(
							"inline-flex h-7.5 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors",
							activa
								? "bg-elevada text-tinta"
								: "text-tinta-tenue hover:text-tinta",
						)}
					>
						<Icono aria-hidden className="h-4 w-4" />
						<span className="hidden sm:inline">{etiqueta}</span>
					</button>
				);
			})}
		</fieldset>
	);
}
