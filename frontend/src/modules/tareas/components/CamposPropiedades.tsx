import { Link2, Repeat } from "lucide-react";
import { Combobox } from "@/core/components/ui/Combobox";
import { cn } from "@/core/utils/cn";
import type {
	EstadoTarea,
	PrioridadTarea,
	RecurrenciaTarea,
	TareaDto,
} from "../api/tareasApi";
import {
	ETIQUETAS_ESTADO,
	ETIQUETAS_PRIORIDAD,
	ETIQUETAS_RECURRENCIA,
	estados,
	prioridades,
	recurrencias,
} from "../schemas/tareaSchemas";
import { diaLocal } from "../utils/calendario";
import { IconoEstado, IconoPrioridad } from "./celdas";

interface CampoProps<T> {
	valor: T;
	onChange: (valor: T) => void;
}

const iconoTenue = "size-4 shrink-0 text-tinta-tenue";

/** `conRevision`: tareas de equipo o proyecto, las únicas que pasan por «En revisión». */
export const CampoEstado = ({
	valor,
	onChange,
	conRevision,
}: CampoProps<EstadoTarea> & { conRevision: boolean }) => (
	<Combobox
		label="Estado"
		opciones={estados
			.filter((estado) => conRevision || estado !== "en_revision")
			.map((estado) => ({
				id: estado,
				etiqueta: ETIQUETAS_ESTADO[estado],
				icono: <IconoEstado estado={estado} />,
			}))}
		valor={valor}
		onChange={onChange}
	>
		<IconoEstado estado={valor} />
		{ETIQUETAS_ESTADO[valor]}
	</Combobox>
);

export const CampoPrioridad = ({
	valor,
	onChange,
}: CampoProps<PrioridadTarea>) => (
	<Combobox
		label="Prioridad"
		opciones={prioridades.map((prioridad) => ({
			id: prioridad,
			etiqueta: ETIQUETAS_PRIORIDAD[prioridad],
			icono: <IconoPrioridad prioridad={prioridad} />,
		}))}
		valor={valor}
		onChange={onChange}
	>
		<IconoPrioridad prioridad={valor} />
		{ETIQUETAS_PRIORIDAD[valor]}
	</Combobox>
);

/**
 * Tareas del mismo sitio de las que depende (#229). `actuales` da nombre a las ya
 * elegidas aunque no estén entre las candidatas cargadas.
 */
export function CampoDependencias({
	valor,
	onChange,
	candidatas,
	actuales,
}: CampoProps<number[]> & {
	candidatas: TareaDto[];
	actuales: TareaDto["dependencias"];
}) {
	const opciones = [
		...actuales.filter((d) => !candidatas.some((t) => t.id === d.id)),
		...candidatas,
	].map((t) => ({
		id: t.id,
		etiqueta: t.titulo,
		icono: <IconoEstado estado={t.estado} />,
	}));
	const resumen =
		valor.length > 1
			? `${valor.length} tareas`
			: (opciones.find((o) => o.id === valor[0])?.etiqueta ??
				(valor.length === 1 ? "1 tarea" : "Ninguna"));
	return (
		<Combobox
			label="Depende de"
			multiple
			opciones={opciones}
			valor={valor}
			onChange={onChange}
		>
			<Link2 aria-hidden className={iconoTenue} />
			<span className="truncate">{resumen}</span>
		</Combobox>
	);
}

/** `""` = no se repite. */
export const CampoRecurrencia = ({
	valor,
	onChange,
}: CampoProps<"" | RecurrenciaTarea>) => (
	<Combobox
		label="Repetición"
		opciones={[
			{ id: "" as const, etiqueta: "No se repite" },
			...recurrencias.map((r) => ({
				id: r,
				etiqueta: ETIQUETAS_RECURRENCIA[r],
			})),
		]}
		valor={valor}
		onChange={onChange}
	>
		<Repeat aria-hidden className={iconoTenue} />
		{valor ? ETIQUETAS_RECURRENCIA[valor] : "No se repite"}
	</Combobox>
);

/** Días de los atajos de fecha; «próxima semana» es el lunes que viene. */
export function diasAtajo(hoy: Date) {
	const en = (dias: number) =>
		diaLocal(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias));
	return {
		Hoy: en(0),
		Mañana: en(1),
		"Próx. semana": en((8 - hoy.getDay()) % 7 || 7),
	};
}

/** Botones bajo un campo de fecha; `""` = sin fecha. */
export function AtajosFecha({ valor, onChange }: CampoProps<string>) {
	const atajos = Object.entries(diasAtajo(new Date()));
	const boton =
		"cursor-pointer rounded px-1.5 py-0.5 text-xs text-tinta-tenue hover:bg-elevada hover:text-tinta";
	return (
		<div className="flex flex-wrap gap-1">
			{atajos.map(([etiqueta, dia]) => (
				<button
					key={etiqueta}
					type="button"
					aria-pressed={valor === dia}
					onClick={() => onChange(dia)}
					className={cn(boton, valor === dia && "bg-elevada text-tinta")}
				>
					{etiqueta}
				</button>
			))}
			{valor && (
				<button type="button" onClick={() => onChange("")} className={boton}>
					Sin fecha
				</button>
			)}
		</div>
	);
}
