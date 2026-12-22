import { PuntoColor } from "@/core/components/ui/PuntoColor";
import {
	ListTodo,
	NotebookPen,
	Pencil,
	Plus,
	Star,
	Trash2,
} from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Badge, type BadgeProps } from "@/core/components/ui/Badge";
import { Button } from "@/core/components/ui/Button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/Card";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { Dialog } from "@/core/components/ui/Dialog";
import { Select } from "@/core/components/ui/Select";
import { Paginacion, paginarLista } from "@/core/components/ui/Table";
import { useEquiposQuery } from "@/modules/equipos/hooks/useEquipos";
import type { OrganizacionDto } from "@/modules/organizaciones/api/organizacionesApi";
import { useMiembrosQuery } from "@/modules/organizaciones/hooks/useMiembros";
import { puedeEn } from "@/modules/organizaciones/utils/permisos";
import type { EstadoProyecto, ProyectoDto } from "../api/proyectosApi";
import { useGestionProyectos, useProyectosQuery } from "../hooks/useProyectos";
import { MAX_FIJADOS, useProyectosFijados } from "../hooks/useProyectosFijados";
import { ETIQUETA_ESTADO } from "../schemas/proyectoSchemas";
import { ProgresoProyecto } from "./ProgresoProyecto";
import { ProyectoForm } from "./ProyectoForm";

export const VARIANTE_ESTADO: Record<EstadoProyecto, BadgeProps["variant"]> = {
	activo: "success",
	en_pausa: "warning",
	terminado: "default",
};

/** Proyectos de la organización (RN-30 a 32): todos los ven; crear, editar y borrar según permisos. */
export function ProyectosCard({
	organizacion,
}: {
	organizacion: OrganizacionDto;
}) {
	const organizacionId = organizacion.id;
	const navigate = useNavigate();
	const [estado, setEstado] = useState<EstadoProyecto>();
	const { data: proyectos } = useProyectosQuery(organizacionId, estado);
	const [pagina, setPagina] = useState(1);
	const paginaProyectos = paginarLista(proyectos ?? [], pagina);
	const { data: equipos = [] } = useEquiposQuery(organizacionId);
	const { data: miembros = [] } = useMiembrosQuery(organizacionId);
	const nombreEquipo = new Map(equipos.map((e) => [e.id, e.nombre]));
	const { eliminar } = useGestionProyectos(organizacionId);
	const fijar = useProyectosFijados(organizacionId);
	/** `null` = cerrado; `"nuevo"` = alta; un DTO = edición. */
	const [editando, setEditando] = useState<ProyectoDto | "nuevo" | null>(null);
	const [borrando, setBorrando] = useState<ProyectoDto | null>(null);

	return (
		<Card>
			<CardHeader className="flex flex-row items-start justify-between gap-4">
				<div>
					<CardTitle>Proyectos</CardTitle>
					<CardDescription>
						Cada proyecto tiene al menos un integrante: un equipo o una persona
						suelta.
					</CardDescription>
				</div>
				{puedeEn(organizacion, "proyectos:crear") && (
					<Button size="sm" onClick={() => setEditando("nuevo")}>
						<Plus className="h-4 w-4" />
						Nuevo proyecto
					</Button>
				)}
			</CardHeader>
			<CardContent className="space-y-4">
				<Select
					label="Filtrar por estado"
					className="sm:w-64"
					value={estado ?? ""}
					onChange={(e) => {
						setEstado((e.target.value || undefined) as EstadoProyecto);
						setPagina(1);
					}}
				>
					<option value="">Todos</option>
					{Object.entries(ETIQUETA_ESTADO).map(([valor, etiqueta]) => (
						<option key={valor} value={valor}>
							{etiqueta}
						</option>
					))}
				</Select>
				{proyectos && proyectos.length === 0 ? (
					<p className="text-sm text-tinta-tenue">
						{estado
							? "Ningún proyecto en ese estado."
							: "Aún no hay proyectos."}
					</p>
				) : (
					<ul className="divide-y divide-borde">
						{paginaProyectos.datos.map((proyecto) => (
							<li
								key={proyecto.id}
								className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm sm:flex-nowrap"
							>
								<div className="min-w-0 flex-1 basis-full sm:basis-0">
									<p className="flex items-center gap-2 font-medium text-tinta">
										<PuntoColor color={proyecto.color} />
										<Link
											to="/organizaciones/$id/proyectos/$proyectoId"
											params={{
												id: String(organizacionId),
												proyectoId: String(proyecto.id),
											}}
											className="truncate hover:underline"
										>
											{proyecto.nombre}
										</Link>
										<Badge
											variant={VARIANTE_ESTADO[proyecto.estado]}
											className="shrink-0 whitespace-nowrap"
										>
											{ETIQUETA_ESTADO[proyecto.estado]}
										</Badge>
									</p>
									<p className="truncate text-xs text-tinta-tenue">
										{[
											...proyecto.equipoIds.map(
												(id) => nombreEquipo.get(id) ?? "…",
											),
											...(proyecto.integranteIds.length > 0
												? [
														`${proyecto.integranteIds.length} ${proyecto.integranteIds.length === 1 ? "persona" : "personas"}`,
													]
												: []),
										].join(" · ")}
									</p>
									<ProgresoProyecto proyecto={proyecto} />
								</div>
								<div className="ml-auto flex shrink-0 items-center gap-1">
									{(() => {
										const fijado = fijar.fijados.includes(proyecto.id);
										return (
											<Button
												variant="ghost"
												size="sm"
												aria-pressed={fijado}
												aria-label={`${fijado ? "Desfijar" : "Fijar"} ${proyecto.nombre} en el menú`}
												title={
													!fijado && fijar.lleno
														? `Máximo ${MAX_FIJADOS} proyectos fijados`
														: fijado
															? "Desfijar del menú"
															: "Fijar en el menú"
												}
												disabled={!fijado && fijar.lleno}
												onClick={() => fijar.alternar(proyecto.id)}
											>
												<Star
													className={
														fijado
															? "h-4 w-4 fill-yellow-400 text-yellow-400"
															: "h-4 w-4"
													}
												/>
											</Button>
										);
									})()}
									<Button
										variant="ghost"
										size="sm"
										aria-label={`Tareas de ${proyecto.nombre}`}
										title="Tareas"
										onClick={() =>
											navigate({
												to: "/organizaciones/$id/proyectos/$proyectoId",
												params: {
													id: String(organizacionId),
													proyectoId: String(proyecto.id),
												},
											})
										}
									>
										<ListTodo className="h-4 w-4" />
									</Button>
									<Button
										variant="ghost"
										size="sm"
										aria-label={`Notas de ${proyecto.nombre}`}
										title="Notas"
										onClick={() =>
											navigate({
												to: "/organizaciones/$id/notas",
												params: { id: String(organizacionId) },
												search: { proyectoId: proyecto.id },
											})
										}
									>
										<NotebookPen className="h-4 w-4" />
									</Button>
									{puedeEn(organizacion, "proyectos:editar") && (
										<Button
											variant="ghost"
											size="sm"
											aria-label={`Editar el proyecto ${proyecto.nombre}`}
											title="Editar"
											onClick={() => setEditando(proyecto)}
										>
											<Pencil className="h-4 w-4" />
										</Button>
									)}
									{puedeEn(organizacion, "proyectos:eliminar") && (
										<Button
											variant="dangerGhost"
											size="sm"
											aria-label={`Eliminar el proyecto ${proyecto.nombre}`}
											title="Eliminar"
											onClick={() => setBorrando(proyecto)}
										>
											<Trash2 className="h-4 w-4" />
										</Button>
									)}
								</div>
							</li>
						))}
					</ul>
				)}
				{paginaProyectos.totalPaginas > 1 && (
					<Paginacion {...paginaProyectos} onCambioPagina={setPagina} />
				)}
			</CardContent>

			<Dialog
				abierto={editando !== null}
				onCerrar={() => setEditando(null)}
				titulo={editando === "nuevo" ? "Nuevo proyecto" : "Editar proyecto"}
			>
				{editando !== null && (
					<ProyectoForm
						key={editando === "nuevo" ? "nuevo" : editando.id}
						organizacionId={organizacionId}
						inicial={editando === "nuevo" ? undefined : editando}
						equipos={equipos}
						miembros={miembros}
						onGuardado={() => setEditando(null)}
					/>
				)}
			</Dialog>

			<ConfirmDialog
				abierto={borrando !== null}
				titulo={`¿Eliminar el proyecto «${borrando?.nombre ?? ""}»?`}
				mensaje="Sus tareas pasan a la organización y sus notas, a quien las creó. Sus equipos e integrantes siguen en la organización."
				textoConfirmar="Eliminar"
				peligroso
				isLoading={eliminar.isPending}
				onCancelar={() => setBorrando(null)}
				onConfirmar={() =>
					borrando &&
					eliminar.mutate(borrando.id, { onSuccess: () => setBorrando(null) })
				}
			/>
		</Card>
	);
}
