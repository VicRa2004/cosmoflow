import { useStore } from "@tanstack/react-form";
import { ChevronRight } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useAppForm } from "@/core/components/form/useAppForm";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { Kbd } from "@/core/components/ui/Kbd";
import { cn } from "@/core/utils/cn";
import { ArchivosAdjuntos } from "@/modules/adjuntos/components/ArchivosAdjuntos";
import {
	type AccionesEditorMarkdown,
	EditorMarkdown,
} from "@/modules/adjuntos/components/EditorMarkdown";
import { SelectorTags } from "@/modules/tags/components/SelectorTags";
import type { NotaDto } from "../api/notasApi";
import { useAutoguardadoNota } from "../hooks/useAutoguardadoNota";
import { useCarpetasQuery } from "../hooks/useCarpetas";
import { useCrearNotaMutation } from "../hooks/useNotasMutation";
import { useEnlacesEntrantesQuery } from "../hooks/useNotasQuery";
import {
	type ContextoNotaSearch,
	notaAFormValues,
	notaFormSchema,
	notaFormVacio,
} from "../schemas/notaSchemas";
import { ordenEnArbol, rutaDe } from "../utils/arbolCarpetas";
import {
	calcularEstadisticasNota,
	extraerEncabezados,
} from "../utils/resumenNota";
import { BarraSuperiorNota } from "./BarraSuperiorNota";
import { EnlacesEntrantes } from "./EnlacesEntrantes";

const CLAVE_ANCHO = "cosmoflow-nota-ancho-completo";

function leerAnchoCompleto(): boolean {
	try {
		return localStorage.getItem(CLAVE_ANCHO) === "1";
	} catch {
		return false;
	}
}

interface NotaFormProps {
	/**
	 * Sin `inicial` crea (con el botón o Ctrl+S); con él, edita y se guarda sola tras
	 * una pausa al escribir, con Ctrl+S y al salir.
	 */
	inicial?: NotaDto;
	/** Al crear: proyecto donde va (sin él, personal). */
	contexto?: ContextoNotaSearch;
	/** Al crear, con la nota recién creada. */
	onGuardada: (nota: NotaDto) => void;
	/** Al restaurar una versión del historial. */
	onRestaurada?: (nota: NotaDto) => void;
	onVolver: () => void;
}

/** Documento de una nota como en Obsidian: título, propiedades plegadas y el editor. */
export function NotaForm({
	inicial,
	contexto,
	onGuardada,
	onRestaurada,
	onVolver,
}: NotaFormProps) {
	const crear = useCrearNotaMutation();
	const proyectoId =
		(inicial ? inicial.proyectoId : contexto?.proyectoId) ?? null;
	const organizacionId =
		(inicial ? inicial.organizacionId : contexto?.organizacionId) ?? null;
	const { data: carpetas = [] } = useCarpetasQuery(proyectoId ?? undefined);
	const { data: enlaces = [] } = useEnlacesEntrantesQuery(inicial?.id);
	const accionesEditorRef = useRef<AccionesEditorMarkdown | null>(null);
	const [anchoCompleto, setAnchoCompleto] = useState(leerAnchoCompleto);

	const iniciales = inicial
		? notaAFormValues(inicial)
		: { ...notaFormVacio, carpetaId: String(contexto?.carpetaId ?? "") };
	const guardarAhoraRef = useRef<() => Promise<void>>(() => Promise.resolve());
	const marcarGuardadaRef = useRef<() => void>(() => {});

	const form = useAppForm({
		defaultValues: iniciales,
		validators: { onSubmit: notaFormSchema },
		onSubmit: async ({ value }) => {
			if (inicial) return guardarAhoraRef.current().catch(() => {});
			const datos = notaFormSchema.parse(value);
			const nota = await crear.mutateAsync(
				proyectoId ? { ...datos, proyectoId } : datos,
			);
			marcarGuardadaRef.current();
			onGuardada(nota);
		},
	});

	const valores = useStore(form.store, (estado) => estado.values);
	const { estado, salida, guardarAhora, marcarGuardada, marcarDescartada } =
		useAutoguardadoNota({
			inicial,
			iniciales,
			valores,
			obtenerValoresActuales: () => form.state.values,
			estaEnviando: () => form.state.isSubmitting,
			enviarCreacion: () => form.handleSubmit(),
		});
	guardarAhoraRef.current = guardarAhora;
	marcarGuardadaRef.current = marcarGuardada;

	const ruta = inicial ? rutaDe(inicial.carpetaId, carpetas) : [];
	const estadisticas = useMemo(
		() => calcularEstadisticasNota(valores.contenido),
		[valores.contenido],
	);
	const encabezados = useMemo(
		() => extraerEncabezados(valores.contenido),
		[valores.contenido],
	);

	const alternarAncho = () => {
		setAnchoCompleto((prev) => {
			const siguiente = !prev;
			try {
				localStorage.setItem(CLAVE_ANCHO, siguiente ? "1" : "0");
			} catch {
				// Sin almacenamiento local disponible.
			}
			return siguiente;
		});
	};

	const claseAncho = anchoCompleto ? "max-w-5xl" : "max-w-3xl";

	return (
		<form.AppForm>
			<form.Formulario
				className={cn("mx-auto space-y-4 transition-[max-width]", claseAncho)}
			>
				<BarraSuperiorNota
					inicial={inicial}
					ruta={ruta}
					estadisticas={estadisticas}
					encabezados={encabezados}
					estado={estado}
					anchoCompleto={anchoCompleto}
					onVolver={onVolver}
					onAlternarAncho={alternarAncho}
					onAbrirBusqueda={() => accionesEditorRef.current?.abrirBusqueda()}
					onIrAEncabezado={(i) => accionesEditorRef.current?.irAEncabezado(i)}
					onEliminada={() => {
						marcarDescartada();
						onVolver();
					}}
					onRestaurada={(nota) => {
						// Lo que hubiera sin guardar no debe pisar la versión restaurada.
						marcarDescartada();
						onRestaurada?.(nota);
					}}
					botonCrear={
						<form.BotonEnviar>
							Crear
							<Kbd
								tecla="S"
								className="border-white/25 bg-white/15 text-white"
							/>
						</form.BotonEnviar>
					}
				/>
				<form.AppField name="titulo">
					{(campo) => (
						<campo.CampoTexto
							aria-label="Título"
							placeholder="Sin título"
							autoFocus={!inicial}
							onKeyDown={(e) => {
								if (
									(e.key === "Enter" &&
										(inicial || campo.state.value.trim().length > 0)) ||
									(e.key === "ArrowDown" &&
										e.currentTarget.selectionStart ===
											e.currentTarget.value.length)
								) {
									e.preventDefault();
									accionesEditorRef.current?.enfocarInicio();
								}
							}}
							className="h-auto border-transparent bg-transparent px-0 py-1 text-2xl font-bold tracking-tight hover:border-transparent focus:border-transparent focus:ring-0 sm:text-3xl"
						/>
					)}
				</form.AppField>
				<details className="group">
					<summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-sm text-tinta-tenue hover:text-tinta [&::-webkit-details-marker]:hidden">
						<ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
						Propiedades
						{valores.tagIds.length > 0 && ` (${valores.tagIds.length} tags)`}
					</summary>
					<div className="mt-3 space-y-4 border-l border-borde pl-4">
						<form.AppField name="color">
							{(campo) => <campo.CampoColorAcento />}
						</form.AppField>
						{carpetas.length > 0 && (
							<form.AppField name="carpetaId">
								{(campo) => (
									<campo.CampoSelect label="Carpeta" className="sm:w-72">
										<option value="">Sin carpeta</option>
										{ordenEnArbol(carpetas).map(({ carpeta, nivel }) => (
											<option key={carpeta.id} value={carpeta.id}>
												{"\u00A0\u00A0".repeat(nivel)}
												{carpeta.nombre}
											</option>
										))}
									</campo.CampoSelect>
								)}
							</form.AppField>
						)}
						<form.AppField name="tagIds">
							{(campo) => (
								<SelectorTags
									valor={campo.state.value}
									onChange={campo.handleChange}
									organizacionId={proyectoId ? organizacionId : null}
								/>
							)}
						</form.AppField>
					</div>
				</details>
				<form.AppField name="contenido">
					{() => (
						<EditorMarkdown
							label="Contenido"
							className="md:-ml-12"
							accionesRef={accionesEditorRef}
							ambito={proyectoId ? { proyectoId } : undefined}
							wikilinks={
								proyectoId && organizacionId
									? { proyectoId, organizacionId }
									: undefined
							}
						/>
					)}
				</form.AppField>
				{enlaces.length > 0 && (
					<div className="border-t border-borde pt-6">
						<EnlacesEntrantes enlaces={enlaces} />
					</div>
				)}
			</form.Formulario>
			{/* Fuera del formulario: sus botones y su selector no deben enviarlo. */}
			{inicial && (
				<div
					className={cn(
						"mx-auto mt-8 border-t border-borde pt-6 transition-[max-width]",
						claseAncho,
					)}
				>
					<ArchivosAdjuntos
						destino={{ recurso: "notas", id: inicial.id }}
						editable
					/>
				</div>
			)}
			<ConfirmDialog
				abierto={salida.status === "blocked"}
				titulo={inicial ? "No se pudo guardar" : "¿Salir sin guardar?"}
				mensaje={
					inicial && estado === "invalido"
						? "La nota necesita un título. Si sales, se perderán los últimos cambios."
						: "Los cambios de esta nota se perderán."
				}
				textoConfirmar="Salir sin guardar"
				peligroso
				onCancelar={() => salida.reset?.()}
				onConfirmar={() => salida.proceed?.()}
			/>
		</form.AppForm>
	);
}
