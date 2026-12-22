import { useNavigate } from "@tanstack/react-router";
import { Columns3, List } from "lucide-react";
import { useState } from "react";
import { usePermisos } from "@/core/auth/usePermisos";
import { Button } from "@/core/components/ui/Button";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { EncabezadoPagina } from "@/core/components/ui/EncabezadoPagina";
import { useNombresContexto } from "@/modules/organizaciones/hooks/useNombresContexto";
import { useTagsDisponibles } from "@/modules/tags/hooks/useTagsDisponibles";
import type { TareaDto } from "../api/tareasApi";
import { AsignarTareaDialog } from "../components/AsignarTareaDialog";
import { BarraAccionesLote } from "../components/BarraAccionesLote";
import { BarraFiltrosTareas } from "../components/BarraFiltrosTareas";
import { CalendarioTareas } from "../components/CalendarioTareas";
import { LineaTiempoTareas } from "../components/LineaTiempoTareas";
import { MenuNuevo } from "../components/MenuNuevo";
import { TableroTareas } from "../components/TableroTareas";
import { TareasTable } from "../components/TareasTable";
import { useFiltrosTareas } from "../hooks/useFiltrosTareas";
import {
	useDuplicarTareaMutation,
	useEliminarTareaMutation,
	useFijarTareaMutation,
} from "../hooks/useTareasMutation";
import { useTareasQuery } from "../hooks/useTareasQuery";
import type {
	ContextoTareaSearch,
	ListaTareasSearch,
} from "../schemas/tareaSchemas";

/** «Tareas · Plataforma»: nombre del equipo, proyecto u organización de la lista. */
function TituloContexto({
	organizacionId,
	equipoId,
	proyectoId,
}: Required<Pick<ContextoTareaSearch, "organizacionId">> &
	ContextoTareaSearch) {
	const { organizacion, grupo } = useNombresContexto({
		organizacionId,
		equipoId,
		proyectoId,
	});
	const nombre = equipoId || proyectoId ? grupo : organizacion;
	return <>Tareas · {nombre ?? "…"}</>;
}

/**
 * Sin `contexto`, las personales; con él, las de esa organización, equipo o
 * proyecto, o las asignadas (a mí o por mí). El selector cambia de una vista a otra.
 */
export function TareasPage({
	contexto = {},
	incrustada = false,
	vistaIncrustada,
}: {
	contexto?: ListaTareasSearch;
	/** Dentro de otra página (la del proyecto): sin cabecera ni selector de contexto. */
	incrustada?: boolean;
	/** La vista que elige esa página; sin ella, la de `contexto.vista`. */
	vistaIncrustada?: "lista" | "tablero" | "calendario" | "linea";
}) {
	const {
		organizacionId,
		equipoId,
		proyectoId,
		asignadas,
		asignadasPorMi,
		porRevisar,
		vista,
	} = contexto;
	// Las asignadas (a mí o por mí) y las por revisar mezclan organizaciones.
	const cruzadas = asignadas || asignadasPorMi || porRevisar;
	const vistaActual = vistaIncrustada ?? vista ?? "lista";
	const enTablero = vistaActual === "tablero";
	// Tablero, calendario y línea de tiempo cargan todas a la vez, sin estado ni página.
	const enLista = vistaActual === "lista";
	const enContexto = organizacionId !== undefined;

	const {
		pagina,
		busqueda,
		estado,
		soloFijadas,
		tagId,
		responsableId,
		orden,
		seleccionadas,
		filtros,
		limpiarSeleccion,
		toggleSeleccion,
		toggleTodas,
		cambiarPagina,
		cambiarEstado,
		cambiarTag,
		cambiarResponsable,
		cambiarBusqueda,
		cambiarOrden,
		toggleSoloFijadas,
		resetearPorContexto,
	} = useFiltrosTareas(contexto);

	const { puede } = usePermisos();
	const { tags: tagsDisponibles, aviso: avisoTags } = useTagsDisponibles(
		enContexto ? organizacionId : undefined,
	);
	// Sin filtro de tag: cada organización tiene los suyos.
	const tags = cruzadas ? [] : tagsDisponibles;
	const navigate = useNavigate();
	const [asignando, setAsignando] = useState<
		(TareaDto & { organizacionId: number }) | null
	>(null);
	const abrir = (tarea: TareaDto) =>
		navigate({ to: "/tareas/$id", params: { id: String(tarea.id) } });
	const editar = (tarea: TareaDto) =>
		navigate({ to: "/tareas/$id/editar", params: { id: String(tarea.id) } });
	const [eliminando, setEliminando] = useState<TareaDto | null>(null);
	const eliminar = useEliminarTareaMutation();
	const duplicar = useDuplicarTareaMutation();
	const fijar = useFijarTareaMutation();

	const { data, isLoading, error } = useTareasQuery(
		{
			...filtros,
			pagina,
			limite: 10,
			// «Por revisar» ya son solo las «En revisión».
			estado: (!porRevisar && estado) || undefined,
		},
		enLista,
	);

	return (
		<div className="space-y-6">
			{!incrustada && (
				<EncabezadoPagina
					titulo={
						enContexto && organizacionId ? (
							<TituloContexto
								organizacionId={organizacionId}
								equipoId={equipoId}
								proyectoId={proyectoId}
							/>
						) : asignadas ? (
							"Tareas · Asignadas a mí"
						) : asignadasPorMi ? (
							"Tareas · Asignadas por mí"
						) : porRevisar ? (
							"Tareas · Por revisar"
						) : (
							"Tareas"
						)
					}
				>
					<Button
						variant="outline"
						aria-pressed={enTablero}
						onClick={() =>
							navigate({
								to: "/tareas",
								search: {
									...contexto,
									vista: enTablero ? undefined : "tablero",
								},
							})
						}
					>
						{enTablero ? (
							<List className="mr-2 h-4 w-4" />
						) : (
							<Columns3 className="mr-2 h-4 w-4" />
						)}
						{enTablero ? "Lista" : "Tablero"}
					</Button>
					<MenuNuevo
						soloTareas
						contexto={
							enContexto ? { organizacionId, equipoId, proyectoId } : undefined
						}
					/>
				</EncabezadoPagina>
			)}

			<BarraFiltrosTareas
				contexto={contexto}
				incrustada={incrustada}
				enLista={enLista}
				porRevisar={porRevisar}
				enContexto={enContexto}
				tags={tags}
				avisoTags={avisoTags}
				estado={estado}
				tagId={tagId}
				responsableId={responsableId}
				busqueda={busqueda}
				orden={orden}
				soloFijadas={soloFijadas}
				onCambioContexto={(search) => {
					resetearPorContexto();
					navigate({ to: "/tareas", search: { ...search, vista } });
				}}
				onCambioEstado={cambiarEstado}
				onCambioTag={cambiarTag}
				onCambioResponsable={cambiarResponsable}
				onCambioBusqueda={cambiarBusqueda}
				onCambioOrden={cambiarOrden}
				onToggleFijadas={toggleSoloFijadas}
			/>

			{enLista && (
				<BarraAccionesLote
					seleccionadas={[...seleccionadas]}
					tags={tags}
					onLimpiar={limpiarSeleccion}
				/>
			)}

			{enTablero ? (
				<TableroTareas filtros={filtros} />
			) : vistaActual === "calendario" ? (
				<CalendarioTareas filtros={filtros} />
			) : vistaActual === "linea" ? (
				<LineaTiempoTareas filtros={filtros} />
			) : (
				<TareasTable
					pagina={data}
					isLoading={isLoading}
					error={error}
					onCambioPagina={cambiarPagina}
					onAbrir={abrir}
					onEditar={editar}
					onEliminar={setEliminando}
					onDuplicar={
						puede("tareas:crear")
							? (tarea) => duplicar.mutate(tarea.id)
							: undefined
					}
					onFijar={
						puede("tareas:actualizar")
							? (tarea) =>
									fijar.mutate({ id: tarea.id, isFijada: !tarea.isFijada })
							: undefined
					}
					seleccionadas={seleccionadas}
					onToggleSeleccion={toggleSeleccion}
					onToggleTodas={toggleTodas}
					onAsignar={enContexto || cruzadas ? setAsignando : undefined}
					mostrarDonde={cruzadas}
				/>
			)}

			{asignando && (
				<AsignarTareaDialog
					key={asignando.id}
					tarea={asignando}
					onCerrar={() => setAsignando(null)}
				/>
			)}

			<ConfirmDialog
				abierto={eliminando !== null}
				titulo="¿Eliminar tarea?"
				mensaje="Irá a la papelera, donde podrás restaurarla durante 30 días."
				textoConfirmar="Eliminar"
				peligroso
				isLoading={eliminar.isPending}
				onCancelar={() => setEliminando(null)}
				onConfirmar={() =>
					eliminando &&
					eliminar.mutate(eliminando.id, {
						onSuccess: () => setEliminando(null),
					})
				}
			/>
		</div>
	);
}
