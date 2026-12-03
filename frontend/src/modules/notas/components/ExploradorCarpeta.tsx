import {
	ChevronRight,
	Copy,
	Download,
	FilePlus,
	FolderInput,
	FolderOpen,
	FolderPlus,
	Pencil,
	Pin,
	Trash2,
} from "lucide-react";
import {
	type DragEvent,
	Fragment,
	type MouseEvent,
	useCallback,
	useState,
} from "react";
import { Button } from "@/core/components/ui/Button";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { cn } from "@/core/utils/cn";
import { usePreferenciasQuery } from "@/modules/configuracion/hooks/usePreferencias";
import type { CarpetaDto, NotaIndiceDto } from "../api/notasApi";
import type { ContextoNotaSearch } from "../schemas/notaSchemas";
import { cadenaDe, contenidoDe, subarbol } from "../utils/arbolCarpetas";
import type { VistaNotas } from "../utils/vistaNotas";
import { type Arrastrado, resaltada, TIPO_ARRASTRE } from "./arrastre";
import {
	type MenuAbierto,
	MenuContextual,
	type OpcionMenu,
} from "./MenuContextual";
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
	const [menu, setMenu] = useState<MenuAbierto>();
	const cerrarMenu = useCallback(() => setMenu(undefined), []);
	// "raiz" o el id de la carpeta sobre la que se arrastra.
	const [destino, setDestino] = useState<number | "raiz">();
	const migas = cadenaDe(seleccionada ?? null, carpetas);
	const actual = migas.at(-1) ?? null;
	const orden = usePreferenciasQuery().data?.ordenNotas;
	const contenido = contenidoDe(actual?.id ?? null, carpetas, notas, orden);
	const vacia = contenido.carpetas.length + contenido.notas.length === 0;
	const resumen = resumenContenido(
		contenido.carpetas.length,
		contenido.notas.length,
	);

	const abrirMenuNota = (nota: NotaIndiceDto) => (e: MouseEvent) => {
		if (!onFijarNota && !onDuplicarNota && !onEliminarNota && !editable) return;
		e.preventDefault();
		e.stopPropagation();
		const opciones: OpcionMenu[] = [];
		if (editable) {
			opciones.push({
				texto: "Mover a…",
				icono: FolderInput,
				onClick: () =>
					onMoverA({
						tipo: "nota",
						id: nota.id,
						nombre: nota.titulo,
						desde: actual?.id ?? null,
					}),
			});
		}
		if (onFijarNota) {
			opciones.push({
				texto: nota.isFijada ? "Desfijar" : "Fijar",
				icono: Pin,
				onClick: () => onFijarNota(nota),
			});
		}
		if (onDuplicarNota) {
			opciones.push({
				texto: "Duplicar",
				icono: Copy,
				onClick: () => onDuplicarNota(nota),
			});
		}
		if (onEliminarNota) {
			opciones.push({
				texto: "Eliminar",
				icono: Trash2,
				peligrosa: true,
				onClick: () => onEliminarNota(nota),
			});
		}
		if (opciones.length === 0) return;
		const caja = e.currentTarget.getBoundingClientRect();
		setMenu({
			x: e.clientX || caja.left + 24,
			y: e.clientY || caja.bottom,
			opciones,
		});
	};

	const abrirMenu = (carpeta: CarpetaDto | null) => (e: MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		const id = carpeta?.id ?? null;
		const opciones: OpcionMenu[] = editable
			? [
					{
						texto: "Nueva nota",
						icono: FilePlus,
						onClick: () => onNuevaNota(id),
					},
					{
						texto: carpeta ? "Nueva subcarpeta" : "Nueva carpeta",
						icono: FolderPlus,
						onClick: () => onNueva(id),
					},
				]
			: [];
		if (carpeta && editable)
			opciones.push(
				{
					texto: "Editar",
					icono: Pencil,
					onClick: () => onEditar(carpeta),
				},
				{
					texto: "Mover a…",
					icono: FolderInput,
					onClick: () =>
						onMoverA({
							tipo: "carpeta",
							id: carpeta.id,
							nombre: carpeta.nombre,
							desde: carpeta.padreId,
						}),
				},
			);
		opciones.push({
			texto: carpeta ? "Descargar (.zip)" : "Descargar todas (.zip)",
			icono: Download,
			onClick: () => onDescargar(carpeta),
		});
		if (carpeta && editable)
			opciones.push({
				texto: "Eliminar",
				icono: Trash2,
				peligrosa: true,
				onClick: () => onEliminar(carpeta),
			});
		// Con teclado (Shift+F10) no hay coordenadas del puntero: junto a la fila.
		const caja = e.currentTarget.getBoundingClientRect();
		const x = e.clientX || caja.left + 24;
		const y = e.clientY || caja.bottom;
		setMenu({ x, y, opciones });
	};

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
		onAbrirMenuCarpeta: abrirMenu,
		onAbrirMenuNota: abrirMenuNota,
		onDuplicarNota,
		onFijarNota,
	};

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<nav
					aria-label="Ruta de la carpeta"
					className="flex flex-wrap items-center gap-0.5 text-sm"
				>
					<button
						type="button"
						onClick={() => onSeleccionar(undefined)}
						onContextMenu={abrirMenu(null)}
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
								onContextMenu={abrirMenu(carpeta)}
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
					<span className="text-xs text-tinta-tenue tabular-nums">
						{resumen}
					</span>
				)}
			</div>

			{/* biome-ignore lint/a11y/noStaticElementInteractions: clic derecho en el hueco = menú de la carpeta abierta; con teclado está en su miga */}
			<div onContextMenu={abrirMenu(actual)}>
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
