import { Link } from "@tanstack/react-router";
import { Copy, FileText, Lock, MoreHorizontal, Pin } from "lucide-react";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { cn } from "@/core/utils/cn";
import {
	contarElementosCarpeta,
	etiquetaElementos,
} from "../utils/arbolCarpetas";
import { formatearFechaNota } from "../utils/vistaNotas";
import { arrastrar, resaltada } from "./arrastre";
import { IconoCarpeta } from "./IconoCarpeta";
import type { VistaNotasProps } from "./VistaListaNotas";

/** Vista en cuadrícula separando carpetas arriba y notas debajo. */
export function VistaCarpetasNotas({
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
	return (
		<div className="space-y-6">
			{carpetas.length > 0 && (
				<section aria-label="Carpetas">
					<h2 className="mb-2.5 text-xs font-medium text-tinta-tenue">
						Carpetas
					</h2>
					<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
						{carpetas.map((carpeta) => {
							const elementos = contarElementosCarpeta(
								carpeta.id,
								todasCarpetas,
								todasNotas,
							);
							return (
								// biome-ignore lint/a11y/noStaticElementInteractions: el contenedor gestiona drop y clic derecho; la navegación vive en el botón
								<div
									key={carpeta.id}
									onContextMenu={onAbrirMenuCarpeta(carpeta)}
									{...soltable(carpeta.id)}
									className={cn(
										"group/carpeta relative flex flex-col rounded-lg border border-borde bg-superficie transition-colors hover:border-borde-fuerte hover:bg-elevada/40",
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
										className="flex w-full flex-col gap-3 rounded-lg p-3.5 text-left"
									>
										<div
											className="flex h-9 w-9 items-center justify-center rounded-md bg-elevada"
											style={
												carpeta.color ? { color: carpeta.color } : undefined
											}
										>
											<IconoCarpeta
												icono={carpeta.icono}
												className={cn(
													"h-5 w-5",
													carpeta.color && "text-current",
												)}
											/>
										</div>
										<div className="min-w-0">
											<span className="block truncate text-sm font-medium text-tinta">
												{carpeta.nombre}
											</span>
											<span className="mt-0.5 block text-xs text-tinta-tenue tabular-nums">
												{etiquetaElementos(elementos)}
											</span>
										</div>
									</button>
									<button
										type="button"
										onClick={onAbrirMenuCarpeta(carpeta)}
										aria-label={`Acciones de ${carpeta.nombre}`}
										title="Más acciones"
										className="absolute top-2.5 right-2.5 rounded p-1 text-tinta-tenue opacity-0 transition-opacity hover:bg-elevada hover:text-tinta group-focus-within/carpeta:opacity-100 group-hover/carpeta:opacity-100 [@media(hover:none)]:opacity-100"
									>
										<MoreHorizontal className="h-3.5 w-3.5" />
									</button>
								</div>
							);
						})}
					</div>
				</section>
			)}

			{notas.length > 0 && (
				<section aria-label="Notas">
					<h2 className="mb-2.5 text-xs font-medium text-tinta-tenue">Notas</h2>
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
						{notas.map((nota) => {
							const fecha = formatearFechaNota(
								orden === "creada" ? nota.createdAt : nota.updatedAt,
							);
							const mostrarMenuNota = Boolean(
								editable || onFijarNota || onDuplicarNota,
							);

							return (
								<div
									key={nota.id}
									className="group/nota relative flex flex-col rounded-lg border border-borde bg-superficie transition-colors hover:border-borde-fuerte hover:bg-elevada/40"
								>
									<Link
										to="/notas/$id"
										params={{ id: String(nota.id) }}
										search={searchNota}
										draggable={editable}
										onDragStart={
											editable
												? arrastrar({ tipo: "nota", id: nota.id })
												: undefined
										}
										onContextMenu={onAbrirMenuNota(nota)}
										className="flex h-full flex-col justify-between gap-3 rounded-lg p-3.5 text-left"
									>
										<div className="space-y-2.5">
											<div className="flex items-center gap-2 pr-16">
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
											</div>
											<h3 className="line-clamp-2 text-sm font-medium text-tinta">
												{nota.titulo}
											</h3>
										</div>
										{fecha && (
											<span className="text-xs text-tinta-tenue tabular-nums">
												{fecha}
											</span>
										)}
									</Link>
									<div
										className={cn(
											"absolute top-2.5 right-2.5 flex items-center gap-0.5 transition-opacity",
											nota.isFijada
												? "opacity-100"
												: "opacity-0 group-focus-within/nota:opacity-100 group-hover/nota:opacity-100 [@media(hover:none)]:opacity-100",
										)}
									>
										{onFijarNota && (
											<button
												type="button"
												onClick={() => onFijarNota(nota)}
												aria-label={
													nota.isFijada ? "Desfijar nota" : "Fijar nota"
												}
												title={nota.isFijada ? "Desfijar" : "Fijar"}
												className={cn(
													"rounded p-1 text-tinta-tenue hover:bg-elevada hover:text-tinta",
													nota.isFijada && "text-indigo-400",
												)}
											>
												<Pin className="h-3.5 w-3.5" />
											</button>
										)}
										{onDuplicarNota && (
											<button
												type="button"
												onClick={() => onDuplicarNota(nota)}
												aria-label="Duplicar nota"
												title="Duplicar"
												className="rounded p-1 text-tinta-tenue hover:bg-elevada hover:text-tinta"
											>
												<Copy className="h-3.5 w-3.5" />
											</button>
										)}
										{mostrarMenuNota && (
											<button
												type="button"
												onClick={onAbrirMenuNota(nota)}
												aria-label={`Acciones de ${nota.titulo}`}
												title="Más acciones"
												className="rounded p-1 text-tinta-tenue hover:bg-elevada hover:text-tinta"
											>
												<MoreHorizontal className="h-3.5 w-3.5" />
											</button>
										)}
									</div>
								</div>
							);
						})}
					</div>
				</section>
			)}
		</div>
	);
}
