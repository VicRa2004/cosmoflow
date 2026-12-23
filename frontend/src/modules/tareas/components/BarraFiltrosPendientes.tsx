import { SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";
import { textoListaRecortada } from "@/core/components/ui/AvisoListaRecortada";
import { Button } from "@/core/components/ui/Button";
import { Input } from "@/core/components/ui/Input";
import { Select } from "@/core/components/ui/Select";
import { useOrganizacionesQuery } from "@/modules/organizaciones/hooks/useOrganizacionesQuery";
import { useTagsDisponibles } from "@/modules/tags/hooks/useTagsDisponibles";
import { useDestinosTareas } from "../hooks/useDestinosTareas";
import { ETIQUETAS_PRIORIDAD, prioridades } from "../schemas/tareaSchemas";
import type {
	EstadoFiltroPendientes,
	EstadoFiltrosPendientes,
	PresetVencimiento,
	PrioridadFiltroPendientes,
	TipoFiltroPendientes,
} from "../utils/filtrosPendientes";

const LIMITE_ORGS = 10;

function OpcionesDestinoOrganizacion({
	organizacionId,
	nombre,
	tipo,
}: {
	organizacionId: number;
	nombre: string;
	tipo: TipoFiltroPendientes;
}) {
	const { equipos, proyectos } = useDestinosTareas(organizacionId);
	const mostrarOrg = tipo === "" || tipo === "organizacion";
	const mostrarEquipos =
		(tipo === "" || tipo === "equipo") && equipos.length > 0;
	const mostrarProyectos =
		(tipo === "" || tipo === "proyecto") && proyectos.length > 0;

	if (!mostrarOrg && !mostrarEquipos && !mostrarProyectos) return null;

	return (
		<optgroup label={nombre}>
			{mostrarOrg && (
				<option value={`o:${organizacionId}`}>{nombre} · organización</option>
			)}
			{mostrarEquipos &&
				equipos.map((e) => (
					<option key={`e${e.id}`} value={`e:${organizacionId}:${e.id}`}>
						Equipo · {e.nombre}
					</option>
				))}
			{mostrarProyectos &&
				proyectos.map((p) => (
					<option key={`p${p.id}`} value={`p:${organizacionId}:${p.id}`}>
						Proyecto · {p.nombre}
					</option>
				))}
		</optgroup>
	);
}

function OpcionesTagsOrganizacion({
	organizacionId,
	nombre,
}: {
	organizacionId: number;
	nombre: string;
}) {
	const { tags } = useTagsDisponibles(organizacionId);
	if (tags.length === 0) return null;
	return (
		<optgroup label={nombre}>
			{tags.map((tag) => (
				<option key={tag.id} value={tag.id}>
					{tag.nombre}
				</option>
			))}
		</optgroup>
	);
}

interface BarraFiltrosPendientesProps {
	filtros: EstadoFiltrosPendientes;
	hayFiltrosActivos: boolean;
	cantidadFiltrosActivos: number;
	organizacionSeleccionadaId?: number;
	onCambio: <K extends keyof EstadoFiltrosPendientes>(
		campo: K,
		valor: EstadoFiltrosPendientes[K],
	) => void;
	onLimpiar: () => void;
}

/** Barra de filtros combinables para Pendientes: principales en línea y secundarios en «Más filtros». */
export function BarraFiltrosPendientes({
	filtros,
	hayFiltrosActivos,
	cantidadFiltrosActivos,
	organizacionSeleccionadaId,
	onCambio,
	onLimpiar,
}: BarraFiltrosPendientesProps) {
	const [abiertoMovil, setAbiertoMovil] = useState(false);
	const [masFiltrosAbierto, setMasFiltrosAbierto] = useState(false);

	const { data: organizaciones } = useOrganizacionesQuery({
		pagina: 1,
		limite: LIMITE_ORGS,
		orden: "recientes",
	});
	const listaOrgs = organizaciones?.datos ?? [];
	const avisoOrgs = textoListaRecortada({
		limite: LIMITE_ORGS,
		total: organizaciones?.totalElementos,
		nombre: "organizaciones (las más recientes)",
		femenino: true,
	});

	const { tags: tagsPersonales } = useTagsDisponibles();
	const { tags: tagsOrgSeleccionada } = useTagsDisponibles(
		organizacionSeleccionadaId,
	);
	const mostrarDestinoConcreto =
		filtros.tipo !== "personal" && listaOrgs.length > 0;
	const cantidadSecundarios = [
		filtros.destino,
		filtros.estado,
		filtros.tagId,
	].filter(Boolean).length;

	return (
		<div className="space-y-2">
			<div className="flex items-center justify-between gap-2 sm:hidden">
				<Button
					variant={abiertoMovil || hayFiltrosActivos ? "secondary" : "outline"}
					size="sm"
					aria-expanded={abiertoMovil}
					onClick={() => setAbiertoMovil((v) => !v)}
				>
					<SlidersHorizontal className="h-4 w-4" />
					Filtros
					{cantidadFiltrosActivos > 0 ? ` (${cantidadFiltrosActivos})` : ""}
				</Button>
				{hayFiltrosActivos && (
					<Button variant="ghost" size="sm" onClick={onLimpiar}>
						<X className="h-4 w-4" />
						Limpiar
					</Button>
				)}
			</div>

			<div
				className={`${abiertoMovil ? "flex" : "hidden"} flex-col gap-2 sm:flex sm:flex-row sm:flex-wrap sm:items-center`}
			>
				<div className="w-full sm:w-44">
					<Select
						aria-label="Filtrar por vencimiento"
						value={filtros.vencimiento}
						onChange={(e) =>
							onCambio("vencimiento", e.target.value as PresetVencimiento)
						}
					>
						<option value="">Todas las fechas</option>
						<option value="vencidas">Vencidas</option>
						<option value="hoy">Hoy</option>
						<option value="semana">Esta semana</option>
						<option value="rango">Rango personalizado</option>
						<option value="sin_fecha">Sin fecha</option>
					</Select>
				</div>

				<div className="w-full sm:w-40">
					<Select
						aria-label="Filtrar por tipo"
						value={filtros.tipo}
						onChange={(e) =>
							onCambio("tipo", e.target.value as TipoFiltroPendientes)
						}
					>
						<option value="">Todos los tipos</option>
						<option value="personal">Personal</option>
						<option value="organizacion">Organización</option>
						<option value="equipo">Equipo</option>
						<option value="proyecto">Proyecto</option>
					</Select>
				</div>

				<div className="w-full sm:w-48">
					<Select
						aria-label="Filtrar por prioridad"
						className="truncate"
						value={filtros.prioridad}
						onChange={(e) =>
							onCambio("prioridad", e.target.value as PrioridadFiltroPendientes)
						}
					>
						<option value="">Todas las prioridades</option>
						{prioridades.map((p) => (
							<option key={p} value={p}>
								{ETIQUETAS_PRIORIDAD[p]}
							</option>
						))}
					</Select>
				</div>

				<Button
					variant={
						masFiltrosAbierto || cantidadSecundarios > 0
							? "secondary"
							: "outline"
					}
					size="md"
					aria-expanded={masFiltrosAbierto}
					onClick={() => setMasFiltrosAbierto((v) => !v)}
					className="hidden sm:inline-flex"
				>
					<SlidersHorizontal className="h-4 w-4" />
					Más filtros
					{cantidadSecundarios > 0 ? ` (${cantidadSecundarios})` : ""}
				</Button>

				{hayFiltrosActivos && (
					<Button
						variant="ghost"
						size="sm"
						onClick={onLimpiar}
						className="hidden sm:inline-flex"
					>
						<X className="h-4 w-4" />
						Limpiar
					</Button>
				)}
			</div>

			{filtros.vencimiento === "rango" && (
				<div
					className={`${abiertoMovil ? "flex" : "hidden"} flex-col gap-2 sm:flex sm:flex-row sm:items-center`}
				>
					<div className="w-full sm:w-40">
						<Input
							type="date"
							aria-label="Vence desde"
							value={filtros.venceDesde}
							max={filtros.venceHasta || undefined}
							onChange={(e) => onCambio("venceDesde", e.target.value)}
						/>
					</div>
					<div className="w-full sm:w-40">
						<Input
							type="date"
							aria-label="Vence hasta"
							value={filtros.venceHasta}
							min={filtros.venceDesde || undefined}
							onChange={(e) => onCambio("venceHasta", e.target.value)}
						/>
					</div>
				</div>
			)}

			<div
				className={`${abiertoMovil ? "block" : "hidden"} ${masFiltrosAbierto ? "sm:block sm:rounded-lg sm:border sm:border-borde sm:bg-superficie sm:p-3" : "sm:hidden"}`}
			>
				<div
					className={`grid grid-cols-1 gap-2 sm:gap-3 ${mostrarDestinoConcreto ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
				>
					{mostrarDestinoConcreto && (
						<Select
							label="Proyecto o equipo"
							aria-label="Filtrar por proyecto o equipo"
							className="truncate"
							value={filtros.destino}
							onChange={(e) => onCambio("destino", e.target.value)}
						>
							<option value="">Cualquier equipo o proyecto</option>
							{listaOrgs.map((org) => (
								<OpcionesDestinoOrganizacion
									key={org.id}
									organizacionId={org.id}
									nombre={org.nombre}
									tipo={filtros.tipo}
								/>
							))}
							{avisoOrgs && <option disabled>{avisoOrgs}</option>}
						</Select>
					)}

					<Select
						label="Estado"
						aria-label="Filtrar por estado"
						className="truncate"
						value={filtros.estado}
						onChange={(e) =>
							onCambio("estado", e.target.value as EstadoFiltroPendientes)
						}
					>
						<option value="">Todos los estados</option>
						<option value="pendiente">Pendiente</option>
						<option value="en_progreso">En progreso</option>
					</Select>

					<Select
						label="Tag"
						aria-label="Filtrar por tag"
						className="truncate"
						value={filtros.tagId}
						onChange={(e) => onCambio("tagId", e.target.value)}
					>
						<option value="">Todos los tags</option>
						{organizacionSeleccionadaId ? (
							tagsOrgSeleccionada.map((tag) => (
								<option key={tag.id} value={tag.id}>
									{tag.nombre}
								</option>
							))
						) : (
							<>
								{tagsPersonales.length > 0 && (
									<optgroup label="Personales">
										{tagsPersonales.map((tag) => (
											<option key={tag.id} value={tag.id}>
												{tag.nombre}
											</option>
										))}
									</optgroup>
								)}
								{filtros.tipo !== "personal" &&
									listaOrgs.map((org) => (
										<OpcionesTagsOrganizacion
											key={org.id}
											organizacionId={org.id}
											nombre={org.nombre}
										/>
									))}
							</>
						)}
					</Select>
				</div>
			</div>
		</div>
	);
}
