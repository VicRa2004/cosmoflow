import { Pin, Search } from "lucide-react";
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

	return (
		<div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
			<div className={incrustada ? "hidden" : "w-full sm:w-56"}>
				<SelectorContextoTareas valor={contexto} onChange={onCambioContexto} />
			</div>
			<div className={!enLista || porRevisar ? "hidden" : "w-full sm:w-44"}>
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
				<div className="w-full sm:w-40">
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
					organizacionId={organizacionId}
					equipoId={equipoId}
					proyectoId={proyectoId}
					valor={responsableId}
					onChange={onCambioResponsable}
				/>
			)}
			<div className="relative w-full sm:w-64">
				<Input
					aria-label="Buscar por título"
					placeholder="Buscar por título..."
					value={busqueda}
					onChange={(e) => onCambioBusqueda(e.target.value)}
					className="pl-9"
				/>
				<Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-tinta-tenue" />
			</div>
			{enLista && (
				<div className="w-full sm:w-52">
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
			>
				<Pin className="h-4 w-4" />
				Fijadas
			</Button>
		</div>
	);
}
