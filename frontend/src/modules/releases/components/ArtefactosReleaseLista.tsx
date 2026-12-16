import {
	Download,
	FileArchive,
	FileCode,
	FileImage,
	FileText,
	Package,
	Smartphone,
	Trash2,
	Upload,
} from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { getErrorMessage } from "@/core/api/client";
import { Badge } from "@/core/components/ui/Badge";
import { Button } from "@/core/components/ui/Button";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { Select } from "@/core/components/ui/Select";
import { cn } from "@/core/utils/cn";
import {
	type AmbitoProyectoReleases,
	type ArtefactoReleaseDto,
	type PlataformaArtefacto,
	releasesApi,
} from "../api/releasesApi";
import {
	useEliminarArtefactoMutation,
	useSubirArtefactosMutation,
} from "../hooks/useReleases";
import {
	ETIQUETA_PLATAFORMA,
	EXTENSIONES_ACEPTADAS_RELEASE,
	formatearTamanoBytes,
	PLATAFORMAS_ARTEFACTO,
} from "../schemas/releaseSchemas";
import { BotonCopiar } from "./BotonCopiar";

function IconoArtefacto({ plataforma }: { plataforma: PlataformaArtefacto }) {
	switch (plataforma) {
		case "android":
		case "ios":
			return <Smartphone className="h-4 w-4 shrink-0 text-tinta-tenue" />;
		case "recursos":
			return <FileImage className="h-4 w-4 shrink-0 text-tinta-tenue" />;
		case "web":
			return <FileCode className="h-4 w-4 shrink-0 text-tinta-tenue" />;
		case "otro":
			return <FileArchive className="h-4 w-4 shrink-0 text-tinta-tenue" />;
		default:
			return <Package className="h-4 w-4 shrink-0 text-tinta-tenue" />;
	}
}

const fechaCorta = (iso: string) =>
	new Date(iso).toLocaleString(undefined, {
		dateStyle: "medium",
		timeStyle: "short",
	});

async function descargar(artefacto: ArtefactoReleaseDto) {
	try {
		const blob = await releasesApi.descargarArtefacto(artefacto.url);
		const url = URL.createObjectURL(blob);
		const enlace = document.createElement("a");
		enlace.href = url;
		enlace.download = artefacto.nombre;
		enlace.click();
		URL.revokeObjectURL(url);
	} catch (error) {
		toast.error(getErrorMessage(error));
	}
}

export function ArtefactosReleaseLista({
	ambito,
	releaseId,
	artefactos,
	editable,
}: {
	ambito: AmbitoProyectoReleases;
	releaseId: number;
	artefactos: ArtefactoReleaseDto[];
	editable: boolean;
}) {
	const subir = useSubirArtefactosMutation(ambito, releaseId);
	const eliminar = useEliminarArtefactoMutation(ambito, releaseId);
	const entrada = useRef<HTMLInputElement>(null);
	const [encima, setEncima] = useState(false);
	const [plataforma, setPlataforma] = useState<PlataformaArtefacto | "auto">(
		"auto",
	);
	const [aEliminar, setAEliminar] = useState<ArtefactoReleaseDto>();

	const plataformaEnvio = plataforma === "auto" ? undefined : plataforma;

	const soltar = (e: DragEvent) => {
		e.preventDefault();
		setEncima(false);
		if (e.dataTransfer.files.length > 0 && !subir.isPending) {
			subir.mutate({
				archivos: [...e.dataTransfer.files],
				plataforma: plataformaEnvio,
			});
		}
	};

	return (
		<div className="space-y-3">
			{editable && (
				// biome-ignore lint/a11y/noStaticElementInteractions: soltar es un atajo; el botón interno es la vía accesible
				<div
					onDragOver={(e) => {
						e.preventDefault();
						setEncima(true);
					}}
					onDragLeave={() => setEncima(false)}
					onDrop={soltar}
					className={cn(
						"rounded-lg border border-dashed border-borde bg-fondo/50 p-3 text-sm text-tinta-tenue transition-colors",
						encima && "border-indigo-500 bg-indigo-500/5",
					)}
				>
					{subir.progreso ? (
						<div className="space-y-2">
							<p role="status" className="truncate text-tinta-suave">
								Subiendo {subir.progreso.nombre} (
								{Math.round(subir.progreso.fraccion * 100)}%)…
							</p>
							<progress
								className="h-1.5 w-full accent-indigo-500"
								value={subir.progreso.fraccion}
								max={1}
								aria-label={`Progreso de subida de ${subir.progreso.nombre}`}
							/>
						</div>
					) : (
						<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
							<p className="text-xs sm:text-sm">
								Arrastra builds (`.aab`, `.apk`, `.ipa`, `.exe`, `.AppImage`,
								`.dmg`, `.zip`, capturas o ficha) o súbelos directo.
							</p>
							<div className="flex shrink-0 items-center gap-2">
								<Select
									aria-label="Plataforma del artefacto"
									value={plataforma}
									onChange={(e) =>
										setPlataforma(
											e.target.value as PlataformaArtefacto | "auto",
										)
									}
									className="h-8 w-36 text-xs"
								>
									<option value="auto">Auto (por archivo)</option>
									{PLATAFORMAS_ARTEFACTO.map((p) => (
										<option key={p} value={p}>
											{ETIQUETA_PLATAFORMA[p]}
										</option>
									))}
								</Select>
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => entrada.current?.click()}
								>
									<Upload className="h-4 w-4" />
									Subir
								</Button>
							</div>
						</div>
					)}
					<input
						ref={entrada}
						type="file"
						multiple
						accept={EXTENSIONES_ACEPTADAS_RELEASE}
						className="hidden"
						onChange={(e) => {
							const elegidos = [...(e.target.files ?? [])];
							e.target.value = "";
							if (elegidos.length > 0) {
								subir.mutate({
									archivos: elegidos,
									plataforma: plataformaEnvio,
								});
							}
						}}
					/>
				</div>
			)}

			{artefactos.length === 0 ? (
				<p className="flex items-center gap-1.5 text-xs text-tinta-tenue">
					<FileText aria-hidden className="h-3.5 w-3.5" />
					Sin artefactos en este release todavía.
				</p>
			) : (
				<ul className="divide-y divide-borde rounded-lg border border-borde bg-fondo/40">
					{artefactos.map((artefacto) => (
						<li
							key={artefacto.id}
							className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
						>
							<div className="flex min-w-0 items-start gap-2.5">
								<div className="mt-0.5">
									<IconoArtefacto plataforma={artefacto.plataforma} />
								</div>
								<div className="min-w-0 space-y-0.5">
									<div className="flex flex-wrap items-center gap-2">
										<span className="truncate text-sm font-medium text-tinta">
											{artefacto.nombre}
										</span>
										<Badge variant="purple">
											{ETIQUETA_PLATAFORMA[artefacto.plataforma]}
										</Badge>
									</div>
									<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-tinta-tenue">
										<span>{formatearTamanoBytes(artefacto.bytes)}</span>
										<span>·</span>
										<span>{fechaCorta(artefacto.createdAt)}</span>
										{artefacto.subidoPor && (
											<>
												<span>·</span>
												<span>{artefacto.subidoPor.nombre}</span>
											</>
										)}
										<span>·</span>
										<span className="inline-flex items-center gap-1 font-mono text-[11px]">
											SHA-256: {artefacto.sha256.slice(0, 12)}…
											<BotonCopiar
												texto={artefacto.sha256}
												etiqueta={`Copiar SHA-256 de ${artefacto.nombre}`}
												className="h-6 min-h-6 min-w-6 px-1.5"
											/>
										</span>
									</div>
								</div>
							</div>

							<div className="flex shrink-0 items-center gap-1 self-end sm:self-center">
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => descargar(artefacto)}
								>
									<Download className="h-4 w-4" />
									Descargar
								</Button>
								{editable && (
									<Button
										type="button"
										variant="dangerGhost"
										size="sm"
										aria-label={`Eliminar ${artefacto.nombre}`}
										title="Eliminar artefacto"
										onClick={() => setAEliminar(artefacto)}
									>
										<Trash2 className="h-4 w-4" />
									</Button>
								)}
							</div>
						</li>
					))}
				</ul>
			)}

			<ConfirmDialog
				abierto={aEliminar !== undefined}
				titulo="¿Eliminar artefacto?"
				mensaje={`Se borrará «${aEliminar?.nombre}» de forma permanente.`}
				textoConfirmar="Eliminar"
				peligroso
				isLoading={eliminar.isPending}
				onCancelar={() => setAEliminar(undefined)}
				onConfirmar={() =>
					aEliminar &&
					eliminar.mutate(aEliminar.id, {
						onSettled: () => setAEliminar(undefined),
					})
				}
			/>
		</div>
	);
}
