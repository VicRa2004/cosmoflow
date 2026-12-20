import { Link } from "@tanstack/react-router";
import { CalendarDays, ChartGantt, Columns3, List } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/core/utils/cn";
import {
	VISTAS_PROYECTO,
	type VistaProyecto,
} from "@/modules/proyectos/schemas/proyectoSchemas";

const VISTAS = [
	{ vista: "lista", etiqueta: "Lista", Icono: List },
	{ vista: "tablero", etiqueta: "Tablero", Icono: Columns3 },
	{ vista: "calendario", etiqueta: "Calendario", Icono: CalendarDays },
	{ vista: "linea", etiqueta: "Línea de tiempo", Icono: ChartGantt },
] as const;

function leerVista(clave: string): VistaProyecto {
	try {
		const guardada = window.localStorage.getItem(clave);
		return VISTAS_PROYECTO.find((v) => v === guardada) ?? "lista";
	} catch {
		return "lista";
	}
}

/** La vista de `?vista=` o, sin ella, la última elegida en ese sitio (`clave`). */
export function useVistaRecordada(clave: string, vistaUrl?: VistaProyecto) {
	useEffect(() => {
		if (!vistaUrl) return;
		try {
			window.localStorage.setItem(clave, vistaUrl);
		} catch {
			// Sin almacenamiento: la vista no se recuerda.
		}
	}, [clave, vistaUrl]);
	return vistaUrl ?? leerVista(clave);
}

/** Lista, Tablero, Calendario y Línea de tiempo: cambia `?vista=` de la ruta actual. */
export function SelectorVistaTareas({ vista }: { vista: VistaProyecto }) {
	return (
		<nav
			aria-label="Vista de las tareas"
			className="inline-flex max-w-full overflow-x-auto rounded-md border border-borde bg-superficie p-0.5"
		>
			{VISTAS.map(({ vista: valor, etiqueta, Icono }) => (
				<Link
					key={valor}
					to="."
					search={(prev) => ({ ...prev, vista: valor })}
					aria-current={vista === valor ? "page" : undefined}
					className={cn(
						"inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-sm text-tinta-tenue transition-colors hover:text-tinta",
						vista === valor && "bg-elevada font-medium text-tinta",
					)}
				>
					<Icono aria-hidden className="size-4" />
					{etiqueta}
				</Link>
			))}
		</nav>
	);
}
