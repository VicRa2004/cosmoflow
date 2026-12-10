import { AtSign, SendHorizontal } from "lucide-react";
import { Button } from "@/core/components/ui/Button";
import { cn } from "@/core/utils/cn";
import type { TareaDto } from "../api/tareasApi";
import {
	MAX_CARACTERES_COMENTARIO,
	useEditorComentario,
} from "../hooks/useEditorComentario";
import { useMiembrosDestino } from "../hooks/useMiembrosDestino";
import type { MencionableComentario } from "../utils/mencionesComentario";
import { MenuMencionesComentario } from "./MenuMencionesComentario";

interface EditorComentarioProps {
	tarea: TareaDto;
	inicial?: string;
	textoEnviar: string;
	autoFocus?: boolean;
	onEnviar: (contenido: string) => Promise<unknown>;
	onCancelar?: () => void;
}

/**
 * Cuadro clásico de comentarios (sin Markdown WYSIWYG) con autocompletado `@`
 * para etiquetar miembros de la organización en tareas compartidas.
 */
export function EditorComentario(props: EditorComentarioProps) {
	const { organizacionId, equipoId, proyectoId } = props.tarea;
	return organizacionId === null ? (
		<EditorComentarioBase {...props} miembros={[]} />
	) : (
		<EditorComentarioCompartida
			{...props}
			organizacionId={organizacionId}
			equipoId={equipoId}
			proyectoId={proyectoId}
		/>
	);
}

function EditorComentarioCompartida({
	organizacionId,
	equipoId,
	proyectoId,
	...props
}: EditorComentarioProps & {
	organizacionId: number;
	equipoId?: number | null;
	proyectoId?: number | null;
}) {
	const miembros = useMiembrosDestino(organizacionId, equipoId, proyectoId);
	return <EditorComentarioBase {...props} miembros={miembros} />;
}

function EditorComentarioBase({
	inicial = "",
	textoEnviar,
	autoFocus = false,
	miembros,
	onEnviar,
	onCancelar,
}: EditorComentarioProps & { miembros: MencionableComentario[] }) {
	const {
		texto,
		indiceActivo,
		enviando,
		error,
		textareaRef,
		sugerencias,
		menuAbierto,
		setIndiceActivo,
		actualizarMencionDesdeCursor,
		insertarMencion,
		abrirSelectorMencion,
		enviar,
		manejarTecla,
		cambiarTexto,
		cerrarMenu,
	} = useEditorComentario({
		inicial,
		autoFocus,
		miembros,
		onEnviar,
		onCancelar,
	});

	const placeholder =
		miembros.length > 0
			? "Escribe un comentario… Usa @ para etiquetar a alguien"
			: "Escribe un comentario…";

	return (
		<div className="relative space-y-1.5">
			{menuAbierto && (
				<MenuMencionesComentario
					sugerencias={sugerencias}
					indiceActivo={indiceActivo}
					onSeleccionar={insertarMencion}
					onHover={setIndiceActivo}
				/>
			)}

			<div
				className={cn(
					"rounded-lg border bg-superficie transition-colors",
					error
						? "border-rose-500/70"
						: "border-borde focus-within:border-indigo-500/70 focus-within:ring-2 focus-within:ring-indigo-500/15",
				)}
			>
				<textarea
					ref={textareaRef}
					value={texto}
					rows={2}
					maxLength={MAX_CARACTERES_COMENTARIO}
					disabled={enviando}
					placeholder={placeholder}
					aria-label="Comentario"
					onChange={(e) =>
						cambiarTexto(e.target.value, e.target.selectionStart)
					}
					onClick={(e) =>
						actualizarMencionDesdeCursor(
							e.currentTarget.value,
							e.currentTarget.selectionStart,
						)
					}
					onKeyUp={(e) => {
						if (
							e.key === "ArrowLeft" ||
							e.key === "ArrowRight" ||
							e.key === "Home" ||
							e.key === "End"
						) {
							actualizarMencionDesdeCursor(
								e.currentTarget.value,
								e.currentTarget.selectionStart,
							);
						}
					}}
					onKeyDown={manejarTecla}
					onBlur={() => {
						// Dejar un instante para permitir el clic sobre una opción del menú.
						setTimeout(cerrarMenu, 120);
					}}
					className="block max-h-56 min-h-[72px] w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-sm leading-relaxed text-tinta placeholder:text-tinta-tenue focus:outline-none disabled:opacity-60"
				/>

				<div className="flex flex-wrap items-center justify-between gap-2 rounded-b-lg border-t border-borde/70 bg-elevada/30 px-2.5 py-2">
					<div className="flex items-center gap-2">
						{miembros.length > 0 && (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={enviando}
								onClick={abrirSelectorMencion}
								className="h-7 px-2 text-xs text-tinta-suave hover:text-tinta"
							>
								<AtSign className="h-3.5 w-3.5" />
								Etiquetar
							</Button>
						)}
						<span className="hidden text-xs text-tinta-tenue sm:inline">
							Ctrl+Enter para enviar
						</span>
					</div>

					<div className="flex items-center gap-2">
						{texto.length > 8_000 && (
							<span className="text-xs text-tinta-tenue">
								{texto.length}/{MAX_CARACTERES_COMENTARIO}
							</span>
						)}
						{onCancelar && (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={enviando}
								onClick={onCancelar}
							>
								Cancelar
							</Button>
						)}
						<Button
							type="button"
							size="sm"
							isLoading={enviando}
							disabled={texto.trim().length === 0}
							onClick={() => void enviar()}
						>
							{!onCancelar && <SendHorizontal className="h-3.5 w-3.5" />}
							{textoEnviar}
						</Button>
					</div>
				</div>
			</div>

			{error && (
				<p role="alert" className="text-xs text-rose-400">
					{error}
				</p>
			)}
		</div>
	);
}
