import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { Spinner } from "@/core/components/ui/Spinner";
import { ArchivosAdjuntos } from "@/modules/adjuntos/components/ArchivosAdjuntos";
import { PaginaLectura } from "@/modules/adjuntos/components/PaginaLectura";
import { TagsBadges } from "@/modules/tags/components/TagsBadges";
import { AccionesNota } from "../components/AccionesNota";
import { NotaCifrada } from "../components/NotaCifrada";
import { EnlacesEntrantes } from "../components/EnlacesEntrantes";
import { useEnlacesEntrantesQuery, useNotaQuery } from "../hooks/useNotasQuery";

/** Lectura de una nota para quien no puede editarla (quien puede, abre el editor). */
export function NotaLecturaPage({ id }: { id: number }) {
	const router = useRouter();
	const navigate = useNavigate();
	const puedeVolver = useCanGoBack();
	const { data: nota, error } = useNotaQuery(id, "lectura");
	const { data: enlaces = [] } = useEnlacesEntrantesQuery(id);
	// Vuelve a donde se abrió; si se entró por URL, a la carpeta de la nota.
	const volver = () =>
		puedeVolver
			? router.history.back()
			: navigate({
					to: "/notas",
					search: {
						organizacionId: nota?.organizacionId ?? undefined,
						proyectoId: nota?.proyectoId ?? undefined,
						carpetaId: nota?.carpetaId ?? undefined,
					},
				});

	if (error) throw error;
	if (!nota) {
		return (
			<div className="flex justify-center py-16 text-tinta-tenue">
				<Spinner />
			</div>
		);
	}
	if (nota.isCifrada) {
		return <NotaCifrada key={nota.id} nota={nota} onVolver={volver} />;
	}
	return (
		<PaginaLectura
			onVolver={volver}
			titulo={nota.titulo}
			contenido={nota.contenido}
			ambito={
				nota.organizacionId && nota.proyectoId
					? {
							organizacionId: nota.organizacionId,
							proyectoId: nota.proyectoId,
						}
					: undefined
			}
			detalles={
				nota.tagIds.length > 0 && (
					<TagsBadges
						tagIds={nota.tagIds}
						organizacionId={nota.organizacionId}
					/>
				)
			}
			acciones={<AccionesNota nota={nota} onEliminada={volver} />}
			pie={
				<div className="space-y-8">
					<ArchivosAdjuntos
						destino={{ recurso: "notas", id: nota.id }}
						editable={false}
					/>
					{enlaces.length > 0 && <EnlacesEntrantes enlaces={enlaces} />}
				</div>
			}
		/>
	);
}
