import { useNavigate } from "@tanstack/react-router";
import {
	FilePlus,
	FolderPlus,
	Pin,
	Search,
	SlidersHorizontal,
	Upload,
} from "lucide-react";
import { useState } from "react";
import { usePermisos } from "@/core/auth/usePermisos";
import { Button } from "@/core/components/ui/Button";
import { EncabezadoPagina } from "@/core/components/ui/EncabezadoPagina";
import { Input } from "@/core/components/ui/Input";
import { Select } from "@/core/components/ui/Select";
import {
	useCambiarPreferenciasMutation,
	usePreferenciasQuery,
} from "@/modules/configuracion/hooks/usePreferencias";
import { useProyectosQuery } from "@/modules/proyectos/hooks/useProyectos";
import { useTagsDisponibles } from "@/modules/tags/hooks/useTagsDisponibles";
import {
	CarpetaDialog,
	type EstadoCarpetaDialog,
} from "../components/CarpetaDialog";
import {
	FiltrosFecha,
	rangosAParams,
	sinRangos,
} from "../components/FiltrosFecha";
import { ImportarObsidianDialog } from "../components/ImportarObsidianDialog";
import { PanelCarpetas } from "../components/PanelCarpetas";
import { ResultadosAgrupados } from "../components/ResultadosAgrupados";
import { SelectorVistaNotas } from "../components/SelectorVistaNotas";
import { useCarpetasQuery } from "../hooks/useCarpetas";
import { useExploradorNotas } from "../hooks/useNotasQuery";
import type { ContextoNotaSearch } from "../schemas/notaSchemas";
import { type OrdenNotas, rutaDe } from "../utils/arbolCarpetas";
import {
	guardarVistaNotas,
	leerVistaNotas,
	type VistaNotas,
} from "../utils/vistaNotas";

const ORDENES: [OrdenNotas, string][] = [
	["nombre", "Nombre"],
	["modificada", "Última modificación"],
	["creada", "Fecha de creación"],
];

/** «Notas · Lanzamiento»: nombre del proyecto de la bóveda. */
function TituloProyecto({
	organizacionId,
	proyectoId,
}: {
	organizacionId: number;
	proyectoId: number;
}) {
	const { data: proyectos } = useProyectosQuery(organizacionId);
	const nombre = proyectos?.find((p) => p.id === proyectoId)?.nombre;
	return <>Notas · {nombre ?? "…"}</>;
}

/**
 * Bóveda como explorador de archivos a página completa: la carpeta abierta
 * (`?carpetaId=`) con sus subcarpetas y notas. Sin `organizacionId`/`proyectoId`,
 * las personales; con ellos, las de ese proyecto (RN-33).
 */
export function BovedaNotas({ contexto }: { contexto: ContextoNotaSearch }) {
	const { organizacionId, proyectoId, carpetaId } = contexto;
	const deProyecto = organizacionId !== undefined && proyectoId !== undefined;
	const ambito = deProyecto ? { organizacionId, proyectoId } : {};

	const { puede } = usePermisos();
	const navigate = useNavigate();
	const abrir = (id?: number) =>
		// Ruta actual: /notas o la página de notas de la organización.
		navigate({ to: ".", search: (prev) => ({ ...prev, carpetaId: id }) });
	const [vista, setVista] = useState<VistaNotas>(leerVistaNotas);
	const cambiarVista = (nueva: VistaNotas) => {
		setVista(nueva);
		guardarVistaNotas(nueva);
	};
	const [busqueda, setBusqueda] = useState("");
	const [tagId, setTagId] = useState("");
	const [soloFijadas, setSoloFijadas] = useState(false);
	const [verFiltros, setVerFiltros] = useState(false);
	const [rangos, setRangos] = useState(sinRangos);
	const [importando, setImportando] = useState(false);
	const [dialogoCarpeta, setDialogoCarpeta] = useState<EstadoCarpetaDialog>();
	const { data: carpetas = [] } = useCarpetasQuery(
		deProyecto ? proyectoId : undefined,
	);
	const { tags, aviso: avisoTags } = useTagsDisponibles(
		deProyecto ? organizacionId : undefined,
	);
	const orden = usePreferenciasQuery().data?.ordenNotas ?? "nombre";
	const cambiarPreferencias = useCambiarPreferenciasMutation();
	const filtrosFecha = Object.values(rangos).filter(Boolean).length;
	const filtrosActivos = filtrosFecha + (tagId ? 1 : 0);
	const texto = busqueda.trim();
	const filtrando = !!texto || !!tagId || soloFijadas || filtrosFecha > 0;
	const { data: notas = [], isLoading } = useExploradorNotas({
		busqueda: texto || undefined,
		tagId: tagId ? Number(tagId) : undefined,
		fijada: soloFijadas || undefined,
		...rangosAParams(rangos),
		...(deProyecto && { proyectoId }),
	});

	return (
		<div className="space-y-4">
			<EncabezadoPagina
				titulo={
					deProyecto ? (
						<TituloProyecto
							organizacionId={organizacionId}
							proyectoId={proyectoId}
						/>
					) : (
						"Notas"
					)
				}
			>
				{puede("notas:crear") && (
					<div className="flex flex-wrap items-center gap-2">
						<Button
							variant="ghost"
							aria-label="Importar de Obsidian"
							title="Importar de Obsidian"
							onClick={() => setImportando(true)}
						>
							<Upload className="h-4 w-4" />
							<span className="hidden sm:inline">Importar</span>
						</Button>
						<Button
							variant="outline"
							onClick={() => setDialogoCarpeta({ padreId: carpetaId ?? null })}
						>
							<FolderPlus className="h-4 w-4" />
							Crear carpeta
						</Button>
						<Button
							onClick={() =>
								navigate({
									to: "/notas/nueva",
									search: { ...ambito, carpetaId },
								})
							}
						>
							<FilePlus className="h-4 w-4" />
							Nueva nota
						</Button>
					</div>
				)}
			</EncabezadoPagina>

			<div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
				<div className="flex flex-wrap items-center gap-2">
					<div className="relative w-full sm:w-72">
						<Input
							aria-label="Buscar en título y contenido"
							placeholder="Buscar..."
							value={busqueda}
							onChange={(e) => setBusqueda(e.target.value)}
							className="pl-9"
						/>
						<Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-tinta-tenue" />
					</div>
					<Button
						variant={soloFijadas ? "secondary" : "outline"}
						aria-label="Fijadas"
						title="Solo fijadas"
						aria-pressed={soloFijadas}
						onClick={() => setSoloFijadas((v) => !v)}
					>
						<Pin className="h-4 w-4" />
						Fijadas
					</Button>
					<Button
						variant={verFiltros || filtrosActivos > 0 ? "secondary" : "outline"}
						aria-label="Filtros"
						title="Filtros"
						aria-expanded={verFiltros}
						onClick={() => setVerFiltros((v) => !v)}
					>
						<SlidersHorizontal className="h-4 w-4" />
						Filtros
						{filtrosActivos > 0 && (
							<span className="tabular-nums">({filtrosActivos})</span>
						)}
					</Button>
				</div>

				<div className="flex items-center gap-2">
					<Select
						aria-label="Ordenar notas y carpetas"
						title="Ordenar"
						value={orden}
						onChange={(e) =>
							cambiarPreferencias.mutate({
								ordenNotas: e.target.value as OrdenNotas,
							})
						}
						className="w-auto"
					>
						{ORDENES.map(([valor, texto]) => (
							<option key={valor} value={valor}>
								{texto}
							</option>
						))}
					</Select>
					<SelectorVistaNotas vista={vista} onChange={cambiarVista} />
				</div>
			</div>

			{verFiltros && (
				<div className="flex flex-wrap items-center gap-3 rounded-lg border border-borde bg-superficie p-3">
					{tags.length > 0 && (
						<Select
							aria-label="Filtrar por tag"
							value={tagId}
							onChange={(e) => setTagId(e.target.value)}
							className="sm:w-56"
						>
							<option value="">Todos los tags</option>
							{tags.map((tag) => (
								<option key={tag.id} value={tag.id}>
									{tag.nombre}
								</option>
							))}
							{avisoTags && <option disabled>{avisoTags}</option>}
						</Select>
					)}
					<FiltrosFecha valor={rangos} onChange={setRangos} />
					{filtrosActivos > 0 && (
						<Button
							variant="ghost"
							onClick={() => {
								setTagId("");
								setRangos(sinRangos);
							}}
						>
							Limpiar
						</Button>
					)}
				</div>
			)}

			{filtrando ? (
				<ResultadosAgrupados
					notas={notas}
					carpetas={carpetas}
					orden={orden}
					search={ambito}
					cargando={isLoading}
					onAbrirCarpeta={(id) => {
						setBusqueda("");
						setTagId("");
						setSoloFijadas(false);
						setRangos(sinRangos);
						abrir(id);
					}}
				/>
			) : (
				<PanelCarpetas
					vista={vista}
					carpetas={carpetas}
					notas={notas}
					searchNota={ambito}
					proyectoId={deProyecto ? proyectoId : undefined}
					seleccionada={carpetaId}
					onSeleccionar={abrir}
					onAbrirCarpetaDialog={setDialogoCarpeta}
				/>
			)}

			<p className="text-xs text-tinta-tenue tabular-nums">
				{notas.length} {notas.length === 1 ? "nota" : "notas"} en total
			</p>

			<CarpetaDialog
				estado={dialogoCarpeta}
				carpetas={carpetas}
				proyectoId={deProyecto ? proyectoId : undefined}
				onCerrar={() => setDialogoCarpeta(undefined)}
			/>
			<ImportarObsidianDialog
				abierto={importando}
				onCerrar={() => setImportando(false)}
				proyectoId={deProyecto ? proyectoId : undefined}
				carpetaId={carpetaId}
				nombreDestino={rutaDe(carpetaId ?? null, carpetas).at(-1) ?? "la raíz"}
			/>
		</div>
	);
}
