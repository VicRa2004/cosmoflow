import { AlertCircle, ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import type { Key, ReactNode } from "react";
import { getErrorMessage } from "@/core/api/client";
import { cn } from "@/core/utils/cn";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { Spinner } from "./Spinner";

/** Forma de las respuestas paginadas del backend. */
export interface Pagina<T> {
	datos: T[];
	pagina: number;
	totalElementos: number;
	totalPaginas: number;
}

/** Una página de una lista ya cargada entera, con la forma de las del backend. */
export function paginarLista<T>(
	lista: T[],
	pagina: number,
	limite = 10,
): Pagina<T> {
	const totalPaginas = Math.ceil(lista.length / limite);
	// Si se borra lo último de la última página, se queda en la anterior.
	const actual = Math.min(pagina, Math.max(1, totalPaginas));
	return {
		datos: lista.slice((actual - 1) * limite, actual * limite),
		pagina: actual,
		totalElementos: lista.length,
		totalPaginas,
	};
}

export interface Columna<T> {
	cabecera: ReactNode;
	celda: (fila: T) => ReactNode;
	className?: string;
}

/**
 * `className` de la columna con la acción principal: queda a la vista aunque la tabla se desplace.
 * El fondo es opaco (lo tapado no se transparenta) y el degradado suaviza el corte.
 */
export const columnaFija =
	"sticky right-0 whitespace-nowrap bg-superficie text-right transition-colors group-hover/fila:bg-[color-mix(in_oklab,var(--elevada)_50%,var(--superficie))] before:pointer-events-none before:absolute before:inset-y-0 before:right-full before:w-4 before:bg-inherit before:[mask-image:linear-gradient(to_left,black,transparent)]";

export interface TablaProps<T> {
	columnas: Columna<T>[];
	/** Lista simple o página del backend (entonces muestra la paginación). */
	datos: T[] | Pagina<T> | undefined;
	clave: (fila: T) => Key;
	onCambioPagina?: (pagina: number) => void;
	isLoading?: boolean;
	error?: unknown;
	/** Contenido cuando no hay filas; por defecto un `EmptyState` genérico. */
	vacio?: ReactNode;
	etiqueta?: string;
}

export function Tabla<T>({
	columnas,
	datos,
	clave,
	onCambioPagina,
	isLoading,
	error,
	vacio,
	etiqueta,
}: TablaProps<T>) {
	if (isLoading) {
		return (
			<div className="flex justify-center py-16" aria-busy="true">
				<Spinner size="lg" className="text-indigo-500" />
			</div>
		);
	}

	if (error) {
		return (
			<div
				role="alert"
				className="flex items-center gap-3 rounded-lg border border-rose-800 bg-rose-950 p-4 text-sm text-rose-400"
			>
				<AlertCircle className="h-5 w-5 shrink-0" />
				{getErrorMessage(error)}
			</div>
		);
	}

	const filas = Array.isArray(datos) ? datos : (datos?.datos ?? []);
	if (filas.length === 0) {
		return vacio ?? <EmptyState icono={Inbox} titulo="No hay resultados" />;
	}

	return (
		<div className="space-y-4">
			{/* `relative`: sin él, el `sr-only` (absoluto) de una cabecera escapa del scroll y ensancha la página. */}
			<div className="relative overflow-x-auto overscroll-x-contain rounded-lg border border-borde bg-superficie">
				<table className="w-full text-left text-sm" aria-label={etiqueta}>
					<thead className="border-b border-borde text-xs text-tinta-tenue">
						<tr>
							{columnas.map((columna, i) => (
								<th
									// biome-ignore lint/suspicious/noArrayIndexKey: las columnas son fijas
									key={i}
									scope="col"
									className={cn(
										"h-9 whitespace-nowrap px-3 font-medium",
										columna.className,
									)}
								>
									{columna.cabecera}
								</th>
							))}
						</tr>
					</thead>
					<tbody className="divide-y divide-borde">
						{filas.map((fila) => (
							<tr
								key={clave(fila)}
								className="group/fila transition-colors hover:bg-elevada/50"
							>
								{columnas.map((columna, i) => (
									<td
										// biome-ignore lint/suspicious/noArrayIndexKey: las columnas son fijas
										key={i}
										className={cn(
											"px-3 py-3 text-tinta-suave",
											columna.className,
										)}
									>
										{columna.celda(fila)}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>

			{datos && !Array.isArray(datos) && onCambioPagina && (
				<Paginacion {...datos} onCambioPagina={onCambioPagina} />
			)}
		</div>
	);
}

/**
 * Acciones de una fila: aparecen al pasar el ratón o al enfocar la fila;
 * en pantallas táctiles (sin hover) siempre visibles.
 */
export function AccionesFila({ children }: { children: ReactNode }) {
	return (
		<div className="flex justify-end opacity-0 group-focus-within/fila:opacity-100 group-hover/fila:opacity-100 [@media(hover:hover)]:[&>button]:px-2 [@media(hover:none)]:gap-1 [@media(hover:none)]:opacity-100">
			{children}
		</div>
	);
}

export function Paginacion({
	pagina,
	totalPaginas,
	totalElementos,
	onCambioPagina,
}: Omit<Pagina<unknown>, "datos"> & {
	onCambioPagina: (pagina: number) => void;
}) {
	const total = Math.max(1, totalPaginas);
	return (
		<nav
			aria-label="Paginación"
			className="flex flex-col gap-3 px-1 sm:flex-row sm:items-center sm:justify-between"
		>
			<p className="text-xs text-tinta-tenue">
				Página <span className="font-semibold text-tinta">{pagina}</span> de{" "}
				<span className="font-semibold text-tinta">{total}</span> ·{" "}
				{totalElementos} en total
			</p>
			<div className="flex items-center gap-2">
				<Button
					variant="outline"
					size="sm"
					disabled={pagina <= 1}
					onClick={() => onCambioPagina(pagina - 1)}
				>
					<ChevronLeft className="h-4 w-4" />
					Anterior
				</Button>
				<Button
					variant="outline"
					size="sm"
					disabled={pagina >= total}
					onClick={() => onCambioPagina(pagina + 1)}
				>
					Siguiente
					<ChevronRight className="h-4 w-4" />
				</Button>
			</div>
		</nav>
	);
}
