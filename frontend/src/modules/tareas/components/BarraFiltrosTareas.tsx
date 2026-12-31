import { Pin, Search, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/core/components/ui/Button";
import { Input } from "@/core/components/ui/Input";
import { Select } from "@/core/components/ui/Select";
import type { EstadoTarea, OrdenTareas } from "../api/tareasApi";
import { useMiembrosDestino } from "../hooks/useMiembrosDestino";
import {
	type ContextoTareaSearch,
	ETIQUETAS_ESTADO,
	ETIQUETAS_ORDEN_TAREA,
	type ListaTareasSearch,
} from "../schemas/tareaSchemas";
import { SelectorContextoTareas } from "./SelectorContextoTareas";

interface TagOpcion {
	id: number;
	nombre: string;
}

/** Quienes ven las tareas del contexto (RN-23); oculto mientras cargan. */
function FiltroResponsable({
	organizacionId,
	equipoId,
	proyectoId,
	valor,
	onChange,
	className,
}: Required<Pick<ContextoTareaSearch, "organizacionId">> &
	ContextoTareaSearch & {
		valor: string;
		onChange: (valor: string) => void;
		className: string;
	}) {
	const miembros = useMiembrosDestino(organizacionId, equipoId, proyectoId);
	if (miembros.length === 0) return null;
	return (
		<div className={className}>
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

interface BarraFiltrosTareasProps {
	contexto: ListaTareasSearch;
	incrustada?: boolean;
	enLista: boolean;
	porRevisar: boolean | undefined;
	enContexto: boolean;
	tags: TagOpcion[];
	avisoTags: string | null;
	estado: EstadoTarea | "";
	tagId: string;
	responsableId: string;
	busqueda: string;
	orden: OrdenTareas;
	soloFijadas: boolean;
	onCambioContexto: (search: ContextoTareaSearch) => void;
	onCambioEstado: (valor: EstadoTarea | "") => void;
	onCambioTag: (valor: string) => void;
	onCambioResponsable: (valor: string) => void;
	onCambioBusqueda: (valor: string) => void;
	onCambioOrden: (valor: OrdenTareas) => void;
	onToggleFijadas: () => void;
}

/** Barra superior de filtros para la lista y el tablero de tareas. */
export function BarraFiltrosTareas({
	contexto,
	incrustada = false,
	enLista,
	porRevisar,
	enContexto,
	tags,
	avisoTags,
	estado,
	tagId,
	responsableId,
	busqueda,
	orden,
	soloFijadas,
	onCambioContexto,
	onCambioEstado,
	onCambioTag,
	onCambioResponsable,
	onCambioBusqueda,
	onCambioOrden,
	onToggleFijadas,
}: BarraFiltrosTareasProps) {
	const { organizacionId, equipoId, proyectoId } = contexto;
	// En móvil solo la búsqueda queda a la vista; lo demás, tras «Filtros».
	const [abierto, setAbierto] = useState(false);
	const enMovil = `${abierto ? "" : "max-sm:hidden"} w-full`;
	const activos = [
		// «Pendiente» es el estado de partida.
		enLista && !porRevisar && estado !== "pendiente",
		tagId,
		responsableId,
		soloFijadas,
	].filter(Boolean).length;

	return (
		<div className="flex flex-wrap items-center gap-2">
			<div className="relative min-w-40 flex-1">
				<Input
					aria-label="Buscar por título"
					placeholder="Buscar por título..."
					value={busqueda}
					onChange={(e) => onCambioBusqueda(e.target.value)}
					className="pl-9"
				/>
				<Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-tinta-tenue" />
			</div>
			<Button
				variant={abierto || activos > 0 ? "secondary" : "outline"}
				aria-expanded={abierto}
				onClick={() => setAbierto((v) => !v)}
				className="sm:hidden"
			>
				<SlidersHorizontal className="h-4 w-4" />
				Filtros
				{activos > 0 ? ` (${activos})` : ""}
			</Button>
			<div className={incrustada ? "hidden" : `${enMovil} sm:w-56`}>
				<SelectorContextoTareas valor={contexto} onChange={onCambioContexto} />
			</div>
			<div className={!enLista || porRevisar ? "hidden" : `${enMovil} sm:w-44`}>
				<Select
					aria-label="Filtrar por estado"
					value={estado}
					onChange={(e) => onCambioEstado(e.target.value as EstadoTarea | "")}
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
				<div className={`${enMovil} sm:w-40`}>
					<Select
						aria-label="Filtrar por tag"
						value={tagId}
						onChange={(e) => onCambioTag(e.target.value)}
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
					className={`${enMovil} sm:w-48`}
					organizacionId={organizacionId}
					equipoId={equipoId}
					proyectoId={proyectoId}
					valor={responsableId}
					onChange={onCambioResponsable}
				/>
			)}
			{enLista && (
				<div className={`${enMovil} sm:w-48`}>
					<Select
						aria-label="Ordenar tareas"
						className="truncate"
						value={orden}
						onChange={(e) => onCambioOrden(e.target.value as OrdenTareas)}
					>
						{Object.entries(ETIQUETAS_ORDEN_TAREA).map(([valor, texto]) => (
							<option key={valor} value={valor}>
								{texto}
							</option>
						))}
					</Select>
				</div>
			)}
			<Button
				variant={soloFijadas ? "secondary" : "outline"}
				aria-pressed={soloFijadas}
				onClick={onToggleFijadas}
				className={abierto ? undefined : "max-sm:hidden"}
			>
				<Pin className="h-4 w-4" />
				Fijadas
			</Button>
		</div>
	);
}
