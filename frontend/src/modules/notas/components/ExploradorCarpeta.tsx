import { FilePlus, FolderOpen, FolderPlus } from "lucide-react";
import { type DragEvent, useState } from "react";
import { Button } from "@/core/components/ui/Button";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { usePreferenciasQuery } from "@/modules/configuracion/hooks/usePreferencias";
import type { CarpetaDto, NotaIndiceDto } from "../api/notasApi";
import { useMenuExplorador } from "../hooks/useMenuExplorador";
import type { ContextoNotaSearch } from "../schemas/notaSchemas";
import { cadenaDe, contenidoDe, subarbol } from "../utils/arbolCarpetas";
import type { VistaNotas } from "../utils/vistaNotas";
import { type Arrastrado, TIPO_ARRASTRE } from "./arrastre";
import { MenuContextual } from "./MenuContextual";
import { MigasCarpeta } from "./MigasCarpeta";
import type { Moviendo } from "./MoverDialog";
import { VistaCarpetasNotas } from "./VistaCarpetasNotas";
import { VistaListaNotas } from "./VistaListaNotas";

interface ExploradorCarpetaProps {
	vista: VistaNotas;
	carpetas: CarpetaDto[];
	notas: NotaIndiceDto[];
	searchNota: ContextoNotaSearch;
	/** Carpeta abierta; sin ella, la raíz. */
	seleccionada?: number;
	onSeleccionar: (carpetaId?: number) => void;
	/** Sin menú de edición ni arrastre si no hay permiso. */
	editable: boolean;
	onNuevaNota: (carpetaId: number | null) => void;
	onNueva: (padreId: number | null) => void;
	onEditar: (carpeta: CarpetaDto) => void;
	onEliminar: (carpeta: CarpetaDto) => void;
	/** `null`: todas las notas del ámbito. */
	onDescargar: (carpeta: CarpetaDto | null) => void;
	/** Soltar en `destino` (`null`: la raíz). */
	onMover: (arrastrado: Arrastrado, destino: number | null) => void;
	/** «Mover a…» del menú: abre el selector de carpeta. */
	onMoverA: (moviendo: Moviendo) => void;
	onDuplicarNota?: (nota: NotaIndiceDto) => void;
	onFijarNota?: (nota: NotaIndiceDto) => void;
	onEliminarNota?: (nota: NotaIndiceDto) => void;
}

/**
 * Explorador de archivos con migas de navegación y vistas intercambiables
 * (lista o carpetas). Soporta menú contextual y arrastrar/soltar.
 */
export function ExploradorCarpeta({
	vista,
	carpetas,
	notas,
	searchNota,
	seleccionada,
	onSeleccionar,
	editable,
	onNuevaNota,
	onNueva,
	onEditar,
	onEliminar,
	onDescargar,
	onMover,
	onMoverA,
	onDuplicarNota,
	onFijarNota,
	onEliminarNota,
}: ExploradorCarpetaProps) {
	// "raiz" o el id de la carpeta sobre la que se arrastra.
	const [destino, setDestino] = useState<number | "raiz">();
	const migas = cadenaDe(seleccionada ?? null, carpetas);
	const actual = migas.at(-1) ?? null;
	const orden = usePreferenciasQuery().data?.ordenNotas;
	const contenido = contenidoDe(actual?.id ?? null, carpetas, notas, orden);
	const vacia = contenido.carpetas.length + contenido.notas.length === 0;

	const { menu, cerrarMenu, abrirMenuNota, abrirMenuCarpeta } =
		useMenuExplorador({
			actualId: actual?.id ?? null,
			editable,
			onNuevaNota,
			onNueva,
			onEditar,
			onEliminar,
			onDescargar,
			onMoverA,
			onDuplicarNota,
			onFijarNota,
			onEliminarNota,
		});

	const soltable = (id: number | null) =>
		editable
			? {
					onDragOver: (e: DragEvent) => {
						if (!e.dataTransfer.types.includes(TIPO_ARRASTRE)) return;
						e.preventDefault();
						setDestino(id ?? "raiz");
					},
					onDragLeave: () => setDestino(undefined),
					onDrop: (e: DragEvent) => {
						e.preventDefault();
						setDestino(undefined);
						const dato = e.dataTransfer.getData(TIPO_ARRASTRE);
						if (!dato) return;
						const arrastrado: Arrastrado = JSON.parse(dato);
						// Una carpeta no puede entrar en sí misma ni en una descendiente.
						if (
							arrastrado.tipo === "carpeta" &&
							id !== null &&
							subarbol(arrastrado.id, carpetas).has(id)
						)
							return;
						onMover(arrastrado, id);
					},
				}
			: {};

	const propsVista = {
		carpetas: contenido.carpetas,
		notas: contenido.notas,
		todasCarpetas: carpetas,
		todasNotas: notas,
		searchNota,
		orden,
		editable,
		destino,
		soltable,
		onSeleccionar,
		onAbrirMenuCarpeta: abrirMenuCarpeta,
		onAbrirMenuNota: abrirMenuNota,
		onDuplicarNota,
		onFijarNota,
	};

	return (
		<div className="space-y-3">
			<MigasCarpeta
				migas={migas}
				actual={actual}
				totalCarpetas={contenido.carpetas.length}
				totalNotas={contenido.notas.length}
				destino={destino}
				soltable={soltable}
				onSeleccionar={onSeleccionar}
				onAbrirMenu={abrirMenuCarpeta}
			/>

			{/* biome-ignore lint/a11y/noStaticElementInteractions: clic derecho en el hueco = menú de la carpeta abierta; con teclado está en su miga */}
			<div onContextMenu={abrirMenuCarpeta(actual)}>
				{vacia ? (
					<EmptyState
						icono={FolderOpen}
						titulo={actual ? "Carpeta vacía" : "Aún no tienes notas"}
						descripcion={
							editable
								? actual
									? "Crea una nota o subcarpeta aquí, o arrastra elementos desde otra carpeta."
									: "Organiza tus ideas creando carpetas y notas en markdown."
								: "No hay elementos en esta ubicación."
						}
						accion={
							editable ? (
								<div className="flex flex-wrap items-center justify-center gap-2">
									<Button
										variant="outline"
										size="sm"
										onClick={() => onNueva(actual?.id ?? null)}
									>
										<FolderPlus className="h-4 w-4" />
										Crear carpeta
									</Button>
									<Button
										size="sm"
										onClick={() => onNuevaNota(actual?.id ?? null)}
									>
										<FilePlus className="h-4 w-4" />
										Nueva nota
									</Button>
								</div>
							) : undefined
						}
					/>
				) : vista === "lista" ? (
					<VistaListaNotas {...propsVista} />
				) : (
					<VistaCarpetasNotas {...propsVista} />
				)}
			</div>

			<MenuContextual menu={menu} onCerrar={cerrarMenu} />
		</div>
	);
}
