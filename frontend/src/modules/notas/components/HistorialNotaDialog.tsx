import { History } from "lucide-react";
import { useState } from "react";
import { usePermisos } from "@/core/auth/usePermisos";
import { Button } from "@/core/components/ui/Button";
import { Dialog } from "@/core/components/ui/Dialog";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { Spinner } from "@/core/components/ui/Spinner";
import { cn } from "@/core/utils/cn";
import { ContenidoMarkdown } from "@/modules/adjuntos/components/ContenidoMarkdown";
import type { NotaDto } from "../api/notasApi";
import { useRestaurarVersionMutation } from "../hooks/useNotasMutation";
import {
	useVersionesNotaQuery,
	useVersionNotaQuery,
} from "../hooks/useNotasQuery";

const fecha = (iso: string) =>
	new Date(iso).toLocaleString("es", {
		dateStyle: "medium",
		timeStyle: "short",
	});

/** Versiones anteriores de una nota: elegir una, verla y restaurarla. */
export function HistorialNotaDialog({
	nota,
	abierto,
	onCerrar,
	onRestaurada,
}: {
	nota: NotaDto;
	abierto: boolean;
	onCerrar: () => void;
	onRestaurada?: (nota: NotaDto) => void;
}) {
	const { puede } = usePermisos();
	const [elegida, setElegida] = useState<number>();
	const { data: versiones, isLoading } = useVersionesNotaQuery(
		nota.id,
		abierto,
	);
	const { data: version } = useVersionNotaQuery(nota.id, elegida);
	const restaurar = useRestaurarVersionMutation();
	const cerrar = () => {
		setElegida(undefined);
		onCerrar();
	};
	const ambito =
		nota.organizacionId && nota.proyectoId
			? { organizacionId: nota.organizacionId, proyectoId: nota.proyectoId }
			: undefined;

	return (
		<Dialog
			abierto={abierto}
			onCerrar={cerrar}
			titulo="Historial"
			descripcion="Se guarda una versión al editar el título o el contenido, como mucho cada 10 minutos (hasta 50)."
			className="max-w-4xl"
		>
			{isLoading ? (
				<div className="flex justify-center py-10 text-tinta-tenue">
					<Spinner />
				</div>
			) : !versiones?.length ? (
				<EmptyState
					icono={History}
					titulo="Sin versiones anteriores"
					descripcion="Aparecerán aquí cuando edites la nota."
				/>
			) : (
				<div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
					<ul className="max-h-44 space-y-1 overflow-y-auto sm:max-h-96">
						{versiones.map((v) => (
							<li key={v.id}>
								<button
									type="button"
									aria-pressed={elegida === v.id}
									onClick={() => setElegida(v.id)}
									className={cn(
										"w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-elevada",
										elegida === v.id && "bg-elevada",
									)}
								>
									<span className="block text-tinta">{fecha(v.editadaEn)}</span>
									<span className="block truncate text-xs text-tinta-tenue">
										{v.titulo}
									</span>
								</button>
							</li>
						))}
					</ul>
					<div className="min-w-0 space-y-3 border-t border-borde pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
						{elegida === undefined ? (
							<p className="text-sm text-tinta-tenue">
								Elige una versión para verla.
							</p>
						) : !version ? (
							<Spinner />
						) : (
							<>
								<div className="flex items-center justify-between gap-2">
									<h3 className="truncate font-medium text-tinta">
										{version.titulo}
									</h3>
									{puede("notas:actualizar") && (
										<Button
											size="sm"
											isLoading={restaurar.isPending}
											onClick={() =>
												restaurar.mutate(
													{ id: nota.id, versionId: version.id },
													{
														onSuccess: (restaurada) => {
															cerrar();
															onRestaurada?.(restaurada);
														},
													},
												)
											}
										>
											Restaurar
										</Button>
									)}
								</div>
								<div className="max-h-80 overflow-y-auto">
									{version.contenido.trim() ? (
										<ContenidoMarkdown ambito={ambito}>
											{version.contenido}
										</ContenidoMarkdown>
									) : (
										<p className="text-sm text-tinta-tenue">Sin contenido.</p>
									)}
								</div>
							</>
						)}
					</div>
				</div>
			)}
		</Dialog>
	);
}
