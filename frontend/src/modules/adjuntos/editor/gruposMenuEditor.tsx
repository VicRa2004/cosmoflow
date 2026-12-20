import {
	Bold,
	Calendar,
	CheckSquare,
	Clock,
	Code,
	Code2,
	Columns3,
	FileCode2,
	Heading1,
	Heading2,
	Heading3,
	Image,
	Italic,
	Link2,
	List,
	ListOrdered,
	Minus,
	Pilcrow,
	Quote,
	RemoveFormatting,
	Rows3,
	Strikethrough,
	Table2,
	Trash2,
} from "lucide-react";
import { cn } from "@/core/utils/cn";
import type { AccionTablaMenu, FormatoTextoMenu } from "./accionesMenuEditor";
import type { ContextoMenuEditor, TipoBloqueMenu } from "./contextoMenuEditor";
import type { TipoInsercionMenu } from "./operacionesBloqueEditor";
import { ItemMenuEditor, SeparadorMenu } from "./SubmenuEditor";

const BOTONES_FORMATO: {
	id: Exclude<FormatoTextoMenu, "limpiar">;
	etiqueta: string;
	icono: typeof Bold;
	clave: keyof ContextoMenuEditor["marcas"];
}[] = [
	{
		id: "negrita",
		etiqueta: "Negrita (Ctrl+B)",
		icono: Bold,
		clave: "negrita",
	},
	{
		id: "cursiva",
		etiqueta: "Cursiva (Ctrl+I)",
		icono: Italic,
		clave: "cursiva",
	},
	{
		id: "tachado",
		etiqueta: "Tachado",
		icono: Strikethrough,
		clave: "tachado",
	},
	{
		id: "codigo",
		etiqueta: "Código en línea (Ctrl+E)",
		icono: Code,
		clave: "codigo",
	},
];

export const OPCIONES_BLOQUE: {
	tipo: TipoBloqueMenu;
	texto: string;
	icono: typeof Pilcrow;
	separarAntes?: boolean;
}[] = [
	{ tipo: "parrafo", texto: "Texto", icono: Pilcrow },
	{ tipo: "h1", texto: "Título 1", icono: Heading1 },
	{ tipo: "h2", texto: "Título 2", icono: Heading2 },
	{ tipo: "h3", texto: "Título 3", icono: Heading3 },
	{ tipo: "bullet", texto: "Lista", icono: List, separarAntes: true },
	{ tipo: "ordered", texto: "Lista numerada", icono: ListOrdered },
	{ tipo: "task", texto: "Lista de tareas", icono: CheckSquare },
	{ tipo: "cita", texto: "Cita", icono: Quote, separarAntes: true },
	{ tipo: "codigo", texto: "Bloque de código", icono: Code2 },
];

export const OPCIONES_INSERTAR: {
	tipo: TipoInsercionMenu;
	texto: string;
	icono: typeof Image;
	separarAntes?: boolean;
}[] = [
	{ tipo: "imagen", texto: "Imagen", icono: Image },
	{ tipo: "tabla", texto: "Tabla (3×3)", icono: Table2 },
	{ tipo: "codigo", texto: "Bloque de código", icono: FileCode2 },
	{ tipo: "separador", texto: "Separador", icono: Minus },
	{ tipo: "listaTareas", texto: "Lista de tareas", icono: CheckSquare },
	{
		tipo: "wikilink",
		texto: "Enlace a nota [[…]]",
		icono: Link2,
		separarAntes: true,
	},
	{ tipo: "fecha", texto: "Fecha de hoy", icono: Calendar },
	{ tipo: "fechaHora", texto: "Fecha y hora", icono: Clock },
];

/** Fila superior de formato rápido en el menú contextual del editor. */
export function BarraFormatoMenu({
	contexto,
	onFormato,
	onEnlace,
	onHover,
}: {
	contexto: ContextoMenuEditor;
	onFormato: (formato: FormatoTextoMenu) => void;
	onEnlace: () => void;
	onHover: () => void;
}) {
	return (
		<div
			role="toolbar"
			aria-label="Formato de texto"
			className="flex items-center justify-between gap-0.5 px-1 py-1"
		>
			{BOTONES_FORMATO.map(({ id, etiqueta, icono: Icono, clave }) => {
				const activo = contexto.marcas[clave];
				return (
					<button
						key={id}
						type="button"
						title={etiqueta}
						aria-label={etiqueta}
						aria-pressed={activo}
						onMouseEnter={onHover}
						onClick={() => onFormato(id)}
						className={cn(
							"flex size-7 items-center justify-center rounded-md text-tinta-suave transition-colors hover:bg-elevada hover:text-tinta",
							activo && "bg-indigo-950/70 text-indigo-300",
						)}
					>
						<Icono aria-hidden className="size-3.5" />
					</button>
				);
			})}
			<button
				type="button"
				title={contexto.enlace ? "Editar enlace" : "Insertar enlace"}
				aria-label={contexto.enlace ? "Editar enlace" : "Insertar enlace"}
				aria-pressed={Boolean(contexto.enlace)}
				onMouseEnter={onHover}
				onClick={onEnlace}
				className={cn(
					"flex size-7 items-center justify-center rounded-md text-tinta-suave transition-colors hover:bg-elevada hover:text-tinta",
					contexto.enlace && "bg-indigo-950/70 text-indigo-300",
				)}
			>
				<Link2 aria-hidden className="size-3.5" />
			</button>
			<button
				type="button"
				title="Quitar formato"
				aria-label="Quitar formato"
				onMouseEnter={onHover}
				onClick={() => onFormato("limpiar")}
				className="flex size-7 items-center justify-center rounded-md text-tinta-suave transition-colors hover:bg-elevada hover:text-tinta"
			>
				<RemoveFormatting aria-hidden className="size-3.5" />
			</button>
		</div>
	);
}

/** Opciones del submenú Tabla. */
export function OpcionesTablaMenu({
	onAccion,
}: {
	onAccion: (accion: AccionTablaMenu) => void;
}) {
	return (
		<>
			<ItemMenuEditor
				texto="Fila arriba"
				icono={Rows3}
				onElegir={() => onAccion("filaArriba")}
			/>
			<ItemMenuEditor
				texto="Fila abajo"
				icono={Rows3}
				onElegir={() => onAccion("filaAbajo")}
			/>
			<ItemMenuEditor
				texto="Columna a la izquierda"
				icono={Columns3}
				onElegir={() => onAccion("columnaIzquierda")}
			/>
			<ItemMenuEditor
				texto="Columna a la derecha"
				icono={Columns3}
				onElegir={() => onAccion("columnaDerecha")}
			/>
			<SeparadorMenu />
			<ItemMenuEditor
				texto="Eliminar fila"
				icono={Trash2}
				peligrosa
				onElegir={() => onAccion("eliminarFila")}
			/>
			<ItemMenuEditor
				texto="Eliminar columna"
				icono={Trash2}
				peligrosa
				onElegir={() => onAccion("eliminarColumna")}
			/>
		</>
	);
}
