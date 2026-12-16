import { CheckCircle2, Pencil, Tag, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/core/components/ui/Badge";
import { Button } from "@/core/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/core/components/ui/Card";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { ContenidoMarkdown } from "@/modules/adjuntos/components/ContenidoMarkdown";
import type { AmbitoProyectoReleases, ReleaseDto } from "../api/releasesApi";
import {
	ETIQUETA_ESTADO_RELEASE,
	VARIANTE_ESTADO_RELEASE,
} from "../schemas/releaseSchemas";
import { ArtefactosReleaseLista } from "./ArtefactosReleaseLista";

const fecha = (iso: string) =>
	new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });

export function ReleaseCard({
	ambito,
	release,
	editable,
	onEditar,
	onPublicar,
	onEliminar,
	isEliminando,
}: {
	ambito: AmbitoProyectoReleases;
	release: ReleaseDto;
	editable: boolean;
	onEditar: () => void;
	onPublicar: () => void;
	onEliminar: () => void;
	isEliminando: boolean;
}) {
	const [confirmarBorrar, setConfirmarBorrar] = useState(false);

	return (
		<Card className="space-y-4">
			<CardHeader className="gap-3 pb-0 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0 space-y-1">
					<div className="flex flex-wrap items-center gap-2">
						<span className="inline-flex items-center gap-1.5 font-mono text-base font-semibold text-tinta">
							<Tag aria-hidden className="h-4 w-4 text-indigo-400" />v
							{release.version}
						</span>
						<Badge variant={VARIANTE_ESTADO_RELEASE[release.estado]}>
							{ETIQUETA_ESTADO_RELEASE[release.estado]}
						</Badge>
						{release.titulo && (
							<span className="text-sm font-medium text-tinta-suave">
								· {release.titulo}
							</span>
						)}
					</div>
					<p className="text-xs text-tinta-tenue">
						Creado el {fecha(release.createdAt)}
						{release.creadoPor ? ` por ${release.creadoPor.nombre}` : ""}
						{release.publicadoEn
							? ` · Publicado el ${fecha(release.publicadoEn)}`
							: ""}
						{` · ${release.artefactos.length} ${release.artefactos.length === 1 ? "artefacto" : "artefactos"}`}
					</p>
				</div>

				{editable && (
					<div className="flex shrink-0 flex-wrap items-center gap-1.5">
						{release.estado === "borrador" && (
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={onPublicar}
							>
								<CheckCircle2 className="h-4 w-4" />
								Publicar
							</Button>
						)}
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={onEditar}
							aria-label={`Editar release ${release.version}`}
							title="Editar release"
						>
							<Pencil className="h-4 w-4" />
						</Button>
						<Button
							type="button"
							variant="dangerGhost"
							size="sm"
							onClick={() => setConfirmarBorrar(true)}
							aria-label={`Eliminar release ${release.version}`}
							title="Eliminar release"
						>
							<Trash2 className="h-4 w-4" />
						</Button>
					</div>
				)}
			</CardHeader>

			<CardContent className="space-y-4 pt-0">
				{release.notas.trim() !== "" && (
					<div className="rounded-md border border-borde bg-fondo/60 px-3.5 py-2.5 text-sm">
						<ContenidoMarkdown ambito={ambito}>
							{release.notas}
						</ContenidoMarkdown>
					</div>
				)}

				<ArtefactosReleaseLista
					ambito={ambito}
					releaseId={release.id}
					artefactos={release.artefactos}
					editable={editable}
				/>
			</CardContent>

			<ConfirmDialog
				abierto={confirmarBorrar}
				titulo={`¿Eliminar release v${release.version}?`}
				mensaje="Se borrará este release junto con todos sus artefactos subidos."
				textoConfirmar="Eliminar release"
				peligroso
				isLoading={isEliminando}
				onCancelar={() => setConfirmarBorrar(false)}
				onConfirmar={() => {
					onEliminar();
					setConfirmarBorrar(false);
				}}
			/>
		</Card>
	);
}
