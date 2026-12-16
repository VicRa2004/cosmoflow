import {
	ChevronLeft,
	ChevronRight,
	Code2,
	Copy,
	Download,
	ExternalLink,
	Eye,
	FileArchive,
	FileText,
	Folder,
	Table2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getErrorMessage } from "@/core/api/client";
import { Button } from "@/core/components/ui/Button";
import { Dialog } from "@/core/components/ui/Dialog";
import { Spinner } from "@/core/components/ui/Spinner";
import { type ArchivoDto, adjuntosApi } from "../api/adjuntosApi";
import {
	clasificarVistaPrevia,
	type EntradaZip,
	extensionDeArchivo,
	formatearTamanoArchivo,
	formatearTextoVistaPrevia,
	listarEntradasZip,
	MAX_BYTES_TEXTO_VISTA_PREVIA,
	MAX_BYTES_ZIP_VISTA_PREVIA,
	parsearTablaDelimitada,
	type TipoVistaPrevia,
} from "../utils/vistaPreviaArchivo";
import { ContenidoMarkdown } from "./ContenidoMarkdown";

export interface VistaPreviaArchivoDialogProps {
	archivos: ArchivoDto[];
	indice: number | null;
	onCambiarIndice: (indice: number) => void;
	onCerrar: () => void;
	onDescargar: (archivo: ArchivoDto) => void;
}

type EstadoVistaPrevia =
	| { estado: "cargando" }
	| { estado: "error"; mensaje: string }
	| { estado: "no_soportado" }
	| { estado: "blob"; url: string; tipo: "imagen" | "pdf" }
	| {
			estado: "texto";
			contenido: string;
			truncado: boolean;
			tipo: TipoVistaPrevia;
	  }
	| { estado: "zip"; entradas: EntradaZip[] };

const fecha = (iso: string) =>
	new Date(iso).toLocaleString(undefined, {
		dateStyle: "medium",
		timeStyle: "short",
	});

/**
 * Modal de vista previa para archivos adjuntos de tareas y notas.
 * Descarga el contenido autenticado en memoria cuando el formato es previsualizable.
 */
export function VistaPreviaArchivoDialog({
	archivos,
	indice,
	onCambiarIndice,
	onCerrar,
	onDescargar,
}: VistaPreviaArchivoDialogProps) {
	const abierto = indice !== null && indice >= 0 && indice < archivos.length;
	const archivo = abierto ? archivos[indice] : undefined;
	const [carga, setCarga] = useState<EstadoVistaPrevia>({ estado: "cargando" });
	const [modoFuente, setModoFuente] = useState(false);

	useEffect(() => {
		if (!archivo) return;
		setModoFuente(false);
		const tipoVista = clasificarVistaPrevia(archivo);
		if (tipoVista === "no_soportado") {
			setCarga({ estado: "no_soportado" });
			return;
		}
		if (tipoVista === "zip" && archivo.bytes > MAX_BYTES_ZIP_VISTA_PREVIA) {
			setCarga({
				estado: "error",
				mensaje:
					"El archivo ZIP supera los 15 MB permitidos para vista previa. Descárgalo para abrirlo.",
			});
			return;
		}

		let cancelado = false;
		let blobUrl: string | undefined;
		setCarga({ estado: "cargando" });

		(async () => {
			try {
				const blob = await adjuntosApi.descargar(archivo.url);
				if (cancelado) return;

				if (tipoVista === "imagen" || tipoVista === "pdf") {
					const blobTipado = new Blob([blob], {
						type: archivo.tipo || blob.type || "application/octet-stream",
					});
					blobUrl = URL.createObjectURL(blobTipado);
					setCarga({ estado: "blob", url: blobUrl, tipo: tipoVista });
					return;
				}

				if (tipoVista === "zip") {
					const datos = new Uint8Array(await blob.arrayBuffer());
					if (cancelado) return;
					setCarga({ estado: "zip", entradas: listarEntradasZip(datos) });
					return;
				}

				const recorte = blob.slice(0, MAX_BYTES_TEXTO_VISTA_PREVIA);
				const textoCrudo = await recorte.text();
				if (cancelado) return;
				const { texto, truncado } = formatearTextoVistaPrevia(
					textoCrudo,
					archivo.nombre,
				);
				setCarga({
					estado: "texto",
					contenido: texto,
					truncado: truncado || blob.size > MAX_BYTES_TEXTO_VISTA_PREVIA,
					tipo: tipoVista,
				});
			} catch (error) {
				if (!cancelado) {
					setCarga({ estado: "error", mensaje: getErrorMessage(error) });
				}
			}
		})();

		return () => {
			cancelado = true;
			if (blobUrl) URL.revokeObjectURL(blobUrl);
		};
	}, [archivo]);

	useEffect(() => {
		if (!abierto || archivos.length <= 1 || indice === null) return;
		const manejarTeclado = (e: KeyboardEvent) => {
			if (e.key === "ArrowLeft" && indice > 0) {
				e.preventDefault();
				onCambiarIndice(indice - 1);
			} else if (e.key === "ArrowRight" && indice < archivos.length - 1) {
				e.preventDefault();
				onCambiarIndice(indice + 1);
			}
		};
		window.addEventListener("keydown", manejarTeclado);
		return () => window.removeEventListener("keydown", manejarTeclado);
	}, [abierto, archivos.length, indice, onCambiarIndice]);

	const copiarTexto = async (contenido: string) => {
		try {
			await navigator.clipboard.writeText(contenido);
			toast.success("Contenido copiado");
		} catch {
			toast.error("No se pudo copiar el contenido");
		}
	};

	const descripcion = archivo
		? `${formatearTamanoArchivo(archivo.bytes)} · ${archivo.autor.nombre} · ${fecha(archivo.createdAt)}`
		: undefined;

	return (
		<Dialog
			abierto={abierto}
			onCerrar={onCerrar}
			titulo={archivo?.nombre ?? "Vista previa"}
			descripcion={descripcion}
			className="max-w-4xl"
		>
			{archivo && (
				<div className="space-y-4">
					<div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde pb-3">
						<div className="flex items-center gap-2">
							{archivos.length > 1 && indice !== null && (
								<>
									<Button
										variant="outline"
										size="sm"
										disabled={indice <= 0}
										onClick={() => onCambiarIndice(indice - 1)}
										aria-label="Archivo anterior"
									>
										<ChevronLeft className="h-4 w-4" />
									</Button>
									<span className="text-xs text-tinta-tenue tabular-nums">
										{indice + 1} / {archivos.length}
									</span>
									<Button
										variant="outline"
										size="sm"
										disabled={indice >= archivos.length - 1}
										onClick={() => onCambiarIndice(indice + 1)}
										aria-label="Archivo siguiente"
									>
										<ChevronRight className="h-4 w-4" />
									</Button>
								</>
							)}
						</div>

						<div className="flex flex-wrap items-center gap-2">
							{carga.estado === "texto" &&
								(carga.tipo === "markdown" || carga.tipo === "tabla") && (
									<Button
										variant="outline"
										size="sm"
										onClick={() => setModoFuente((prev) => !prev)}
									>
										{modoFuente ? (
											<>
												{carga.tipo === "tabla" ? (
													<Table2 className="h-4 w-4" />
												) : (
													<Eye className="h-4 w-4" />
												)}
												Vista formateada
											</>
										) : (
											<>
												<Code2 className="h-4 w-4" />
												Ver texto plano
											</>
										)}
									</Button>
								)}
							{carga.estado === "texto" && (
								<Button
									variant="outline"
									size="sm"
									onClick={() => copiarTexto(carga.contenido)}
								>
									<Copy className="h-4 w-4" />
									Copiar
								</Button>
							)}
							{carga.estado === "blob" && (
								<Button
									variant="outline"
									size="sm"
									onClick={() =>
										window.open(carga.url, "_blank", "noopener,noreferrer")
									}
								>
									<ExternalLink className="h-4 w-4" />
									Abrir en pestaña
								</Button>
							)}
							<Button
								variant="primary"
								size="sm"
								onClick={() => onDescargar(archivo)}
							>
								<Download className="h-4 w-4" />
								Descargar
							</Button>
						</div>
					</div>

					<ContenidoVistaPrevia
						archivo={archivo}
						carga={carga}
						modoFuente={modoFuente}
						onDescargar={onDescargar}
					/>
				</div>
			)}
		</Dialog>
	);
}

function ContenidoVistaPrevia({
	archivo,
	carga,
	modoFuente,
	onDescargar,
}: {
	archivo: ArchivoDto;
	carga: EstadoVistaPrevia;
	modoFuente: boolean;
	onDescargar: (archivo: ArchivoDto) => void;
}) {
	if (carga.estado === "cargando") {
		return (
			<div className="flex min-h-48 items-center justify-center">
				<Spinner />
			</div>
		);
	}

	if (carga.estado === "error") {
		return (
			<div className="space-y-3 rounded-lg border border-borde bg-elevada p-6 text-center">
				<p className="text-sm text-tinta-suave">{carga.mensaje}</p>
				<Button
					variant="outline"
					size="sm"
					onClick={() => onDescargar(archivo)}
				>
					<Download className="h-4 w-4" />
					Descargar archivo
				</Button>
			</div>
		);
	}

	if (carga.estado === "no_soportado") {
		const ext = extensionDeArchivo(archivo.nombre).toUpperCase() || "archivo";
		return (
			<div className="flex flex-col items-center gap-3 rounded-lg border border-borde bg-elevada p-8 text-center">
				<FileText className="h-10 w-10 text-tinta-tenue" />
				<div className="space-y-1">
					<p className="text-sm font-medium text-tinta">
						Vista previa no disponible para archivos {ext}
					</p>
					<p className="text-xs text-tinta-tenue">
						Descarga el archivo para abrirlo con la aplicación correspondiente.
					</p>
				</div>
				<Button
					variant="primary"
					size="sm"
					onClick={() => onDescargar(archivo)}
				>
					<Download className="h-4 w-4" />
					Descargar {archivo.nombre}
				</Button>
			</div>
		);
	}

	if (carga.estado === "blob") {
		if (carga.tipo === "imagen") {
			return (
				<div className="flex justify-center rounded-lg border border-borde bg-elevada/50 p-2">
					<img
						src={carga.url}
						alt={archivo.nombre}
						className="max-h-[70dvh] w-auto rounded-md object-contain"
					/>
				</div>
			);
		}
		return (
			<iframe
				src={carga.url}
				title={archivo.nombre}
				className="h-[70dvh] w-full rounded-lg border border-borde bg-fondo"
			/>
		);
	}

	if (carga.estado === "zip") {
		return (
			<div className="space-y-2">
				<div className="flex items-center gap-2 text-xs text-tinta-tenue">
					<FileArchive className="h-4 w-4" />
					<span>
						{carga.entradas.length}{" "}
						{carga.entradas.length === 1 ? "elemento" : "elementos"} en el
						archivo comprimido
					</span>
				</div>
				{carga.entradas.length === 0 ? (
					<p className="rounded-lg border border-borde bg-elevada p-4 text-sm text-tinta-tenue">
						El archivo ZIP está vacío.
					</p>
				) : (
					<ul className="max-h-[60dvh] divide-y divide-borde overflow-y-auto rounded-lg border border-borde">
						{carga.entradas.map((entrada) => (
							<li
								key={entrada.nombre}
								className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
							>
								<span className="flex min-w-0 items-center gap-2 font-mono text-tinta">
									{entrada.esCarpeta ? (
										<Folder className="h-3.5 w-3.5 shrink-0 text-tinta-tenue" />
									) : (
										<FileText className="h-3.5 w-3.5 shrink-0 text-tinta-tenue" />
									)}
									<span className="truncate">{entrada.nombre}</span>
								</span>
								{!entrada.esCarpeta && (
									<span className="shrink-0 text-tinta-tenue tabular-nums">
										{formatearTamanoArchivo(entrada.bytes)}
									</span>
								)}
							</li>
						))}
					</ul>
				)}
			</div>
		);
	}

	return (
		<div className="space-y-2">
			{carga.truncado && (
				<p className="rounded-md border border-borde bg-elevada px-3 py-1.5 text-xs text-tinta-suave">
					Vista previa parcial por tamaño. Descarga el archivo para verlo
					completo.
				</p>
			)}
			{carga.tipo === "markdown" && !modoFuente ? (
				<div className="max-h-[65dvh] overflow-y-auto rounded-lg border border-borde bg-fondo p-4">
					<ContenidoMarkdown>{carga.contenido}</ContenidoMarkdown>
				</div>
			) : carga.tipo === "tabla" && !modoFuente ? (
				<VistaTablaArchivo
					contenido={carga.contenido}
					separador={extensionDeArchivo(archivo.nombre) === "tsv" ? "\t" : ","}
				/>
			) : (
				<pre className="max-h-[65dvh] overflow-auto rounded-lg border border-borde bg-elevada p-4 font-mono text-xs whitespace-pre-wrap break-words text-tinta">
					{carga.contenido}
				</pre>
			)}
		</div>
	);
}

function VistaTablaArchivo({
	contenido,
	separador,
}: {
	contenido: string;
	separador: "," | "\t";
}) {
	const { filas, truncado } = parsearTablaDelimitada(contenido, separador);
	if (filas.length === 0) {
		return (
			<p className="rounded-lg border border-borde bg-elevada p-4 text-sm text-tinta-tenue">
				El archivo está vacío.
			</p>
		);
	}
	const [cabecera, ...cuerpo] = filas;
	const columnas = cabecera.map((titulo, pos) => ({
		id: `col-${pos}`,
		pos,
		titulo,
	}));
	const filasConId = cuerpo.map((fila, pos) => ({
		id: `fila-${pos}`,
		fila,
	}));
	return (
		<div className="space-y-2">
			{truncado && (
				<p className="text-xs text-tinta-tenue">
					Mostrando las primeras {filas.length} filas.
				</p>
			)}
			<div className="max-h-[65dvh] overflow-auto rounded-lg border border-borde">
				<table className="w-max min-w-full border-collapse text-left text-xs">
					<thead className="sticky top-0 bg-elevada text-tinta">
						<tr>
							{columnas.map((col) => (
								<th
									key={col.id}
									className="border-b border-r border-borde px-3 py-2 font-semibold last:border-r-0"
								>
									{col.titulo}
								</th>
							))}
						</tr>
					</thead>
					<tbody className="divide-y divide-borde">
						{filasConId.map((item) => (
							<tr key={item.id} className="hover:bg-elevada/50">
								{columnas.map((col) => (
									<td
										key={`${item.id}-${col.id}`}
										className="border-r border-borde px-3 py-1.5 text-tinta-suave last:border-r-0"
									>
										{item.fila[col.pos] ?? ""}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</div>
	);
}
