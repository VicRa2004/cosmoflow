import { Link } from "@tanstack/react-router";
import { ChevronLeft, Package, Plus, Terminal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/core/components/ui/Button";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { EncabezadoPagina } from "@/core/components/ui/EncabezadoPagina";
import { Select } from "@/core/components/ui/Select";
import { Spinner } from "@/core/components/ui/Spinner";
import { useOrganizacionQuery } from "@/modules/organizaciones/hooks/useOrganizacionesQuery";
import { useProyectosQuery } from "@/modules/proyectos/hooks/useProyectos";
import type { EstadoRelease, ReleaseDto } from "../api/releasesApi";
import { GuiaCiCdDialog } from "../components/GuiaCiCdDialog";
import { ReleaseCard } from "../components/ReleaseCard";
import { ReleaseFormDialog } from "../components/ReleaseFormDialog";
import { useGestionReleases, useReleasesQuery } from "../hooks/useReleases";
import {
	ESTADOS_RELEASE,
	ETIQUETA_ESTADO_RELEASE,
} from "../schemas/releaseSchemas";

export function ReleasesProyectoPage({
	organizacionId,
	proyectoId,
}: {
	organizacionId: number;
	proyectoId: number;
}) {
	const ambito = { organizacionId, proyectoId };
	const { data: organizacion } = useOrganizacionQuery(organizacionId);
	const { data: proyectos } = useProyectosQuery(organizacionId);
	const proyecto = proyectos?.find((p) => p.id === proyectoId);

	const [filtroEstado, setFiltroEstado] = useState<EstadoRelease>();
	const {
		data: releases,
		isLoading,
		error,
	} = useReleasesQuery(ambito, filtroEstado);
	const gestion = useGestionReleases(ambito);

	const [dialogoForm, setDialogoForm] = useState<ReleaseDto | "nuevo" | null>(
		null,
	);
	const [guiaAbierta, setGuiaAbierta] = useState(false);

	if (error) throw error;

	return (
		<div className="space-y-5">
			<header className="space-y-3">
				<Link
					to="/organizaciones/$id/proyectos/$proyectoId"
					params={{
						id: String(organizacionId),
						proyectoId: String(proyectoId),
					}}
					className="inline-flex items-center gap-1 text-xs text-tinta-tenue hover:text-tinta"
				>
					<ChevronLeft aria-hidden className="size-3.5" />
					{proyecto?.nombre ?? organizacion?.nombre ?? "Proyecto"}
				</Link>

				<EncabezadoPagina
					titulo="Builds y releases"
					descripcion="Aloja aquí los paquetes compilados, instaladores, capturas y fichas de despliegue del proyecto."
				>
					<Select
						aria-label="Filtrar releases por estado"
						value={filtroEstado ?? ""}
						onChange={(e) =>
							setFiltroEstado((e.target.value as EstadoRelease) || undefined)
						}
						className="w-full sm:w-40"
					>
						<option value="">Todos los estados</option>
						{ESTADOS_RELEASE.map((e) => (
							<option key={e} value={e}>
								{ETIQUETA_ESTADO_RELEASE[e]}
							</option>
						))}
					</Select>
					<Button
						type="button"
						variant="outline"
						onClick={() => setGuiaAbierta(true)}
					>
						<Terminal className="h-4 w-4" />
						API / CI
					</Button>
					<Button type="button" onClick={() => setDialogoForm("nuevo")}>
						<Plus className="h-4 w-4" />
						Nuevo release
					</Button>
				</EncabezadoPagina>
			</header>

			{isLoading ? (
				<div className="flex justify-center py-16 text-tinta-tenue">
					<Spinner />
				</div>
			) : !releases || releases.length === 0 ? (
				<EmptyState
					icono={Package}
					titulo={
						filtroEstado
							? `Sin releases en estado «${ETIQUETA_ESTADO_RELEASE[filtroEstado]}»`
							: "Todavía no hay builds en este proyecto"
					}
					descripcion="Crea el primer release para subir el .aab, .apk, instaladores o recursos de despliegue directamente a Cosmoflow."
					accion={
						<Button type="button" onClick={() => setDialogoForm("nuevo")}>
							<Plus className="h-4 w-4" />
							Crear primer release
						</Button>
					}
				/>
			) : (
				<div className="space-y-4">
					{releases.map((release) => (
						<ReleaseCard
							key={release.id}
							ambito={ambito}
							release={release}
							editable
							onEditar={() => setDialogoForm(release)}
							onPublicar={() =>
								gestion.actualizar.mutate({
									id: release.id,
									datos: { estado: "publicado" },
								})
							}
							onEliminar={() => gestion.eliminar.mutate(release.id)}
							isEliminando={gestion.eliminar.isPending}
						/>
					))}
				</div>
			)}

			<ReleaseFormDialog
				key={dialogoForm === "nuevo" ? "nuevo" : (dialogoForm?.id ?? "cerrado")}
				abierto={dialogoForm !== null}
				editando={
					dialogoForm === "nuevo" ? undefined : (dialogoForm ?? undefined)
				}
				onCerrar={() => setDialogoForm(null)}
				onGuardar={(datos) =>
					dialogoForm === "nuevo" || !dialogoForm
						? gestion.crear.mutateAsync(datos)
						: gestion.actualizar.mutateAsync({ id: dialogoForm.id, datos })
				}
			/>

			<GuiaCiCdDialog
				abierto={guiaAbierta}
				onCerrar={() => setGuiaAbierta(false)}
				ambito={ambito}
			/>
		</div>
	);
}
