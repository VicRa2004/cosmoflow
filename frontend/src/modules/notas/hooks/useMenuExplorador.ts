import {
	Copy,
	Download,
	FilePlus,
	FolderInput,
	FolderPlus,
	Pencil,
	Pin,
	Trash2,
} from "lucide-react";
import { type MouseEvent, useCallback, useState } from "react";
import type { CarpetaDto, NotaIndiceDto } from "../api/notasApi";
import type { MenuAbierto, OpcionMenu } from "../components/MenuContextual";
import type { Moviendo } from "../components/MoverDialog";

interface UseMenuExploradorParams {
	actualId: number | null;
	editable: boolean;
	onNuevaNota: (carpetaId: number | null) => void;
	onNueva: (padreId: number | null) => void;
	onEditar: (carpeta: CarpetaDto) => void;
	onEliminar: (carpeta: CarpetaDto) => void;
	onDescargar: (carpeta: CarpetaDto | null) => void;
	onMoverA: (moviendo: Moviendo) => void;
	onDuplicarNota?: (nota: NotaIndiceDto) => void;
	onFijarNota?: (nota: NotaIndiceDto) => void;
	onEliminarNota?: (nota: NotaIndiceDto) => void;
}

/**
 * Estado y constructores del menú contextual para notas y carpetas
 * en el explorador de notas.
 */
export function useMenuExplorador({
	actualId,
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
}: UseMenuExploradorParams) {
	const [menu, setMenu] = useState<MenuAbierto>();
	const cerrarMenu = useCallback(() => setMenu(undefined), []);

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
						desde: actualId,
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

	const abrirMenuCarpeta = (carpeta: CarpetaDto | null) => (e: MouseEvent) => {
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

	return {
		menu,
		cerrarMenu,
		abrirMenuNota,
		abrirMenuCarpeta,
	};
}
