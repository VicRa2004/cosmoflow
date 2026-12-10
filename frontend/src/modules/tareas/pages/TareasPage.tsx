import { useNavigate } from "@tanstack/react-router";
import { Columns3, List, Pin, Search } from "lucide-react";
import { useState } from "react";
import { usePermisos } from "@/core/auth/usePermisos";
import { EncabezadoPagina } from "@/core/components/ui/EncabezadoPagina";
import { Button } from "@/core/components/ui/Button";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { Input } from "@/core/components/ui/Input";
import { Select } from "@/core/components/ui/Select";
import { destinoDe, type EstadoTarea, type TareaDto } from "../api/tareasApi";
import { AsignarTareaDialog } from "../components/AsignarTareaDialog";
import { BarraAccionesLote } from "../components/BarraAccionesLote";
import { CalendarioTareas } from "../components/CalendarioTareas";
import { LineaTiempoTareas } from "../components/LineaTiempoTareas";
import { MenuNuevo } from "../components/MenuNuevo";
import { SelectorContextoTareas } from "../components/SelectorContextoTareas";
import { TableroTareas } from "../components/TableroTareas";
import { TareasTable } from "../components/TareasTable";
import { useMiembrosDestino } from "../hooks/useMiembrosDestino";
import {
	useDuplicarTareaMutation,
	useEliminarTareaMutation,
	useFijarTareaMutation,
} from "../hooks/useTareasMutation";
import { useTagsDisponibles } from "@/modules/tags/hooks/useTagsDisponibles";
import { useTareasQuery } from "../hooks/useTareasQuery";
import {
	type ContextoTareaSearch,
	ETIQUETAS_ESTADO,
	type ListaTareasSearch,
} from "../schemas/tareaSchemas";
import { useNombresContexto } from "@/modules/organizaciones/hooks/useNombresContexto";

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

/** Quienes ven las tareas del contexto (RN-23); oculto mientras cargan. */
function FiltroResponsable({
	organizacionId,
	equipoId,
	proyectoId,
	valor,
	onChange,
}: Required<Pick<ContextoTareaSearch, "organizacionId">> &
	ContextoTareaSearch & { valor: string; onChange: (valor: string) => void }) {
	const miembros = useMiembrosDestino(organizacionId, equipoId, proyectoId);
	if (miembros.length === 0) return null;
	return (
		<div className="w-full sm:w-48">
			<Select
				aria-label="Filtrar por responsable"
				value={valor}
				onChange={(e) => onChange(e.target.value)}
			>
				<option value="">Todos los responsables</option>
				{miembros.map((m) => (
					<option key={m.id} value={m.id}>
						{m.nombre}
					</option>
				))}
			</Select>
		</div>
	);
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
	const [pagina, setPagina] = useState(1);
	const [busqueda, setBusqueda] = useState("");
	const [estado, setEstado] = useState<EstadoTarea | "">("pendiente");
	const [soloFijadas, setSoloFijadas] = useState(false);
	const [tagId, setTagId] = useState("");
	const [responsableId, setResponsableId] = useState("");
	const [seleccionadas, setSeleccionadas] = useState<Set<number>>(
		() => new Set(),
	);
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
	const limpiarSeleccion = () => setSeleccionadas(new Set());
	const toggleSeleccion = (id: number) =>
		setSeleccionadas((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	const toggleTodas = (ids: number[], seleccionar: boolean) =>
		setSeleccionadas((prev) => {
			const next = new Set(prev);
			for (const id of ids) {
				if (seleccionar) next.add(id);
				else next.delete(id);
			}
			return next;
		});
	const filtros = {
		busqueda: busqueda.trim() || undefined,
		fijada: soloFijadas || undefined,
		tagId: tagId ? Number(tagId) : undefined,
		responsableId: responsableId ? Number(responsableId) : undefined,
		...(asignadas
			? { asignadas }
			: asignadasPorMi
				? { asignadasPorMi }
				: porRevisar
					? { porRevisar }
					: enContexto && destinoDe({ organizacionId, equipoId, proyectoId })),
	};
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

			<div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
				<div className={incrustada ? "hidden" : "w-full sm:w-56"}>
					<SelectorContextoTareas
						valor={contexto}
						onChange={(search) => {
							setPagina(1);
							setTagId("");
							setResponsableId("");
							limpiarSeleccion();
							navigate({ to: "/tareas", search: { ...search, vista } });
						}}
					/>
				</div>
				<div className={!enLista || porRevisar ? "hidden" : "w-full sm:w-44"}>
					<Select
						aria-label="Filtrar por estado"
						value={estado}
						onChange={(e) => {
							setEstado(e.target.value as EstadoTarea | "");
							setPagina(1);
							limpiarSeleccion();
						}}
					>
						<option value="">Todos los estados</option>
						{Object.entries(ETIQUETAS_ESTADO).map(([valor, texto]) => (
							<option key={valor} value={valor}>
								{texto}
							</option>
						))}
					</Select>
				</div>
				{tags.length > 0 && (
					<div className="w-full sm:w-40">
						<Select
							aria-label="Filtrar por tag"
							value={tagId}
							onChange={(e) => {
								setTagId(e.target.value);
								setPagina(1);
								limpiarSeleccion();
							}}
						>
							<option value="">Todos los tags</option>
							{tags.map((tag) => (
								<option key={tag.id} value={tag.id}>
									{tag.nombre}
								</option>
							))}
							{avisoTags && <option disabled>{avisoTags}</option>}
						</Select>
					</div>
				)}
				{enContexto && organizacionId && (
					<FiltroResponsable
						organizacionId={organizacionId}
						equipoId={equipoId}
						proyectoId={proyectoId}
						valor={responsableId}
						onChange={(valor) => {
							setResponsableId(valor);
							setPagina(1);
							limpiarSeleccion();
						}}
					/>
				)}
				<div className="relative w-full sm:w-64">
					<Input
						aria-label="Buscar por título"
						placeholder="Buscar por título..."
						value={busqueda}
						onChange={(e) => {
							setBusqueda(e.target.value);
							setPagina(1);
							limpiarSeleccion();
						}}
						className="pl-9"
					/>
					<Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-tinta-tenue" />
				</div>
				<Button
					variant={soloFijadas ? "secondary" : "outline"}
					aria-pressed={soloFijadas}
					onClick={() => {
						setSoloFijadas((v) => !v);
						setPagina(1);
						limpiarSeleccion();
					}}
				>
					<Pin className="h-4 w-4" />
					Fijadas
				</Button>
			</div>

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
					onCambioPagina={(p) => {
						setPagina(p);
						limpiarSeleccion();
					}}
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
