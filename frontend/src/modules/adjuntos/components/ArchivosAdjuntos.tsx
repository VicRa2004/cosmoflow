import {
	Download,
	Eye,
	File,
	FileArchive,
	FileCode,
	FileImage,
	FileSpreadsheet,
	FileText,
	Paperclip,
	Trash2,
	Upload,
} from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { getErrorMessage } from "@/core/api/client";
import { Button } from "@/core/components/ui/Button";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { Spinner } from "@/core/components/ui/Spinner";
import { cn } from "@/core/utils/cn";
import {
	type ArchivoDto,
	adjuntosApi,
	type DestinoArchivos,
} from "../api/adjuntosApi";
import {
	useArchivosQuery,
	useEliminarArchivoMutation,
	useSubirArchivosMutation,
} from "../hooks/useArchivos";
import { formatearTamanoArchivo } from "../utils/vistaPreviaArchivo";
import { VistaPreviaArchivoDialog } from "./VistaPreviaArchivoDialog";

/** Los que admite el backend (`tipoArchivo.ts`): el selector solo ofrece estos. */
const ACEPTADOS =
	".txt,.md,.csv,.tsv,.json,.sql,.log,.xml,.yaml,.yml,.pdf,.zip,.docx,.xlsx,.pptx,.odt,.ods,.odp,.doc,.xls,.ppt,.png,.jpg,.jpeg,.webp";

const ICONOS: Record<string, typeof File> = {
	zip: FileArchive,
	...Object.fromEntries(
		["png", "jpg", "jpeg", "webp"].map((e) => [e, FileImage]),
	),
	...Object.fromEntries(
		["csv", "tsv", "xls", "xlsx", "ods"].map((e) => [e, FileSpreadsheet]),
	),
	...Object.fromEntries(
		["sql", "json", "xml", "yaml", "yml"].map((e) => [e, FileCode]),
	),
};

function Icono({ nombre }: { nombre: string }) {
	const Componente =
		ICONOS[nombre.split(".").pop()?.toLowerCase() ?? ""] ?? FileText;
	return <Componente className="h-5 w-5 shrink-0 text-tinta-tenue" />;
}

const fecha = (iso: string) =>
	new Date(iso).toLocaleString(undefined, {
		dateStyle: "medium",
		timeStyle: "short",
	});

/** La descarga lleva el Bearer: se baja como blob y se guarda con su nombre. */
async function descargar(archivo: ArchivoDto) {
	try {
		const blob = await adjuntosApi.descargar(archivo.url);
		const url = URL.createObjectURL(blob);
		const enlace = document.createElement("a");
		enlace.href = url;
		enlace.download = archivo.nombre;
		enlace.click();
		URL.revokeObjectURL(url);
	} catch (error) {
		toast.error(getErrorMessage(error));
	}
}

/**
 * Archivos adjuntos de una tarea o nota: soltar o elegir varios, con progreso, y la
 * lista para bajarlos o quitarlos. Con `editable` falso solo se listan y descargan.
 */
export function ArchivosAdjuntos({
	destino,
	editable,
}: {
	destino: DestinoArchivos;
	editable: boolean;
}) {
	const { data: archivos = [], isLoading } = useArchivosQuery(destino);
	const subir = useSubirArchivosMutation(destino);
	const eliminar = useEliminarArchivoMutation(destino);
	const entrada = useRef<HTMLInputElement>(null);
	const [encima, setEncima] = useState(false);
	const [aEliminar, setAEliminar] = useState<ArchivoDto>();
	const [indiceVistaPrevia, setIndiceVistaPrevia] = useState<number | null>(
		null,
	);

	const soltar = (e: DragEvent) => {
		e.preventDefault();
		setEncima(false);
		if (e.dataTransfer.files.length > 0 && !subir.isPending)
			subir.mutate([...e.dataTransfer.files]);
	};

	return (
		<section aria-labelledby="archivos" className="space-y-4">
			<div className="flex items-center gap-2">
				<Paperclip className="h-4 w-4 text-tinta-tenue" />
				<h2 id="archivos" className="text-lg font-semibold text-tinta">
					Archivos adjuntos
					{archivos.length > 0 && (
						<span className="ml-1.5 text-sm font-normal text-tinta-tenue">
							({archivos.length})
						</span>
					)}
				</h2>
			</div>

			{editable && (
				// biome-ignore lint/a11y/noStaticElementInteractions: soltar es un atajo; el botón de dentro es la vía accesible
				<div
					onDragOver={(e) => {
						e.preventDefault();
						setEncima(true);
					}}
					onDragLeave={() => setEncima(false)}
					onDrop={soltar}
					className={cn(
						"rounded-lg border border-dashed border-borde p-4 text-center text-sm text-tinta-tenue transition-colors",
						encima && "border-indigo-400 bg-indigo-500/5",
					)}
				>
					{subir.progreso ? (
						<div className="space-y-2">
							<p className="truncate">Subiendo {subir.progreso.nombre}…</p>
							<progress
								className="h-1.5 w-full overflow-hidden rounded-full accent-indigo-500"
								value={subir.progreso.fraccion}
								max={1}
								aria-label={`Progreso de ${subir.progreso.nombre}`}
							/>
						</div>
					) : (
						<p>
							Arrastra archivos aquí o{" "}
							<Button
								variant="outline"
								size="sm"
								onClick={() => entrada.current?.click()}
							>
								<Upload className="h-4 w-4" />
								Elegir archivos
							</Button>
						</p>
					)}
					<input
						ref={entrada}
						type="file"
						multiple
						accept={ACEPTADOS}
						className="hidden"
						onChange={(e) => {
							const elegidos = [...(e.target.files ?? [])];
							e.target.value = "";
							if (elegidos.length > 0) subir.mutate(elegidos);
						}}
					/>
				</div>
			)}

			{isLoading ? (
				<Spinner />
			) : archivos.length === 0 ? (
				!editable && (
					<p className="text-sm text-tinta-tenue">Sin archivos adjuntos.</p>
				)
			) : (
				<ul className="divide-y divide-borde rounded-lg border border-borde">
					{archivos.map((archivo, indice) => (
						<li key={archivo.id} className="flex items-center gap-3 px-3 py-2">
							<button
								type="button"
								onClick={() => setIndiceVistaPrevia(indice)}
								aria-label={`Abrir vista previa de ${archivo.nombre}`}
								className="flex min-w-0 flex-1 items-center gap-3 rounded text-left transition-colors hover:text-indigo-500 focus-visible:outline-2"
							>
								<Icono nombre={archivo.nombre} />
								<div className="min-w-0 flex-1">
									<p className="truncate text-sm font-medium text-tinta">
										{archivo.nombre}
									</p>
									<p className="truncate text-xs text-tinta-tenue">
										{formatearTamanoArchivo(archivo.bytes)} ·{" "}
										{archivo.autor.nombre} · {fecha(archivo.createdAt)}
									</p>
								</div>
							</button>
							<Button
								variant="ghost"
								size="sm"
								aria-label={`Vista previa de ${archivo.nombre}`}
								title="Vista previa"
								onClick={() => setIndiceVistaPrevia(indice)}
							>
								<Eye className="h-4 w-4" />
							</Button>
							<Button
								variant="ghost"
								size="sm"
								aria-label={`Descargar ${archivo.nombre}`}
								title="Descargar"
								onClick={() => descargar(archivo)}
							>
								<Download className="h-4 w-4" />
							</Button>
							{editable && (
								<Button
									variant="ghost"
									size="sm"
									aria-label={`Quitar ${archivo.nombre}`}
									title="Quitar"
									onClick={() => setAEliminar(archivo)}
								>
									<Trash2 className="h-4 w-4" />
								</Button>
							)}
						</li>
					))}
				</ul>
			)}

			<VistaPreviaArchivoDialog
				archivos={archivos}
				indice={indiceVistaPrevia}
				onCambiarIndice={setIndiceVistaPrevia}
				onCerrar={() => setIndiceVistaPrevia(null)}
				onDescargar={descargar}
			/>

			<ConfirmDialog
				abierto={aEliminar !== undefined}
				titulo="¿Quitar el archivo?"
				mensaje={`«${aEliminar?.nombre}» se borrará para todos los que ven esta ${destino.recurso === "tareas" ? "tarea" : "nota"}.`}
				textoConfirmar="Quitar"
				peligroso
				isLoading={eliminar.isPending}
				onCancelar={() => setAEliminar(undefined)}
				onConfirmar={() =>
					aEliminar &&
					eliminar.mutate(aEliminar, {
						onSettled: () => setAEliminar(undefined),
					})
				}
			/>
		</section>
	);
}
