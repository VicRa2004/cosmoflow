import {
	ArrowDown,
	ArrowLeftToLine,
	ArrowRightToLine,
	ArrowUp,
	Clipboard,
	ClipboardType,
	Copy,
	ExternalLink,
	Link2,
	Scissors,
	Search,
	Trash2,
	Unlink,
} from "lucide-react";
import { toast } from "sonner";
import type { ContextoMenuEditor } from "./contextoMenuEditor";
import { ItemMenuEditor, SeparadorMenu } from "./SubmenuEditor";

/** Grupo de portapapeles del menú contextual. */
export function SeccionPortapapelesMenu({
	haySeleccion,
	onHover,
	onAccion,
}: {
	haySeleccion: boolean;
	onHover: () => void;
	onAccion: (accion: "cortar" | "copiar" | "pegar" | "pegarPlano") => void;
}) {
	return (
		<>
			<ItemMenuEditor
				texto="Cortar"
				icono={Scissors}
				atajo="Ctrl+X"
				deshabilitado={!haySeleccion}
				onHover={onHover}
				onElegir={() => onAccion("cortar")}
			/>
			<ItemMenuEditor
				texto="Copiar"
				icono={Copy}
				atajo="Ctrl+C"
				deshabilitado={!haySeleccion}
				onHover={onHover}
				onElegir={() => onAccion("copiar")}
			/>
			<ItemMenuEditor
				texto="Pegar"
				icono={Clipboard}
				atajo="Ctrl+V"
				onHover={onHover}
				onElegir={() => onAccion("pegar")}
			/>
			<ItemMenuEditor
				texto="Pegar sin formato"
				icono={ClipboardType}
				atajo="Ctrl+⇧+V"
				onHover={onHover}
				onElegir={() => onAccion("pegarPlano")}
			/>
		</>
	);
}

/** Opciones cuando el cursor está sobre un enlace. */
export function SeccionEnlaceMenu({
	enlace,
	onHover,
	onCerrar,
	onQuitar,
}: {
	enlace: NonNullable<ContextoMenuEditor["enlace"]>;
	onHover: () => void;
	onCerrar: () => void;
	onQuitar: () => void;
}) {
	return (
		<>
			<SeparadorMenu />
			{!enlace.esWikilink && (
				<ItemMenuEditor
					texto="Abrir enlace"
					icono={ExternalLink}
					onHover={onHover}
					onElegir={() => {
						onCerrar();
						window.open(enlace.href, "_blank", "noopener,noreferrer");
					}}
				/>
			)}
			<ItemMenuEditor
				texto="Copiar enlace"
				icono={Link2}
				onHover={onHover}
				onElegir={() => {
					onCerrar();
					void navigator.clipboard
						.writeText(enlace.href)
						.then(() => toast.success("Enlace copiado"));
				}}
			/>
			<ItemMenuEditor
				texto="Quitar enlace"
				icono={Unlink}
				onHover={onHover}
				onElegir={onQuitar}
			/>
		</>
	);
}

/** Opciones de sangría cuando el cursor está en una lista. */
export function SeccionListaMenu({
	puedeAnidar,
	onHover,
	onSangria,
}: {
	puedeAnidar: boolean;
	onHover: () => void;
	onSangria: (dir: "anidar" | "sacar") => void;
}) {
	return (
		<>
			<SeparadorMenu />
			<ItemMenuEditor
				texto="Aumentar sangría"
				icono={ArrowRightToLine}
				atajo="Tab"
				deshabilitado={!puedeAnidar}
				onHover={onHover}
				onElegir={() => onSangria("anidar")}
			/>
			<ItemMenuEditor
				texto="Quitar sangría / Salir"
				icono={ArrowLeftToLine}
				atajo="⇧+Tab"
				onHover={onHover}
				onElegir={() => onSangria("sacar")}
			/>
		</>
	);
}

/** Acciones sobre el bloque actual: duplicar, mover, buscar y eliminar. */
export function SeccionBloqueMenu({
	puedeMoverArriba,
	puedeMoverAbajo,
	onHover,
	onDuplicar,
	onMover,
	onAbrirBusqueda,
	onEliminar,
}: {
	puedeMoverArriba: boolean;
	puedeMoverAbajo: boolean;
	onHover: () => void;
	onDuplicar: () => void;
	onMover: (dir: "arriba" | "abajo") => void;
	onAbrirBusqueda?: () => void;
	onEliminar: () => void;
}) {
	return (
		<>
			<ItemMenuEditor
				texto="Duplicar bloque"
				icono={Copy}
				onHover={onHover}
				onElegir={onDuplicar}
			/>
			<ItemMenuEditor
				texto="Mover arriba"
				icono={ArrowUp}
				deshabilitado={!puedeMoverArriba}
				onHover={onHover}
				onElegir={() => onMover("arriba")}
			/>
			<ItemMenuEditor
				texto="Mover abajo"
				icono={ArrowDown}
				deshabilitado={!puedeMoverAbajo}
				onHover={onHover}
				onElegir={() => onMover("abajo")}
			/>
			{onAbrirBusqueda && (
				<ItemMenuEditor
					texto="Buscar y reemplazar…"
					icono={Search}
					atajo="Ctrl+H"
					onHover={onHover}
					onElegir={onAbrirBusqueda}
				/>
			)}
			<SeparadorMenu />
			<ItemMenuEditor
				texto="Eliminar bloque"
				icono={Trash2}
				peligrosa
				onHover={onHover}
				onElegir={onEliminar}
			/>
		</>
	);
}
