import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Users } from "lucide-react";
import { useState } from "react";
import { usePermisos } from "@/core/auth/usePermisos";
import { Button } from "@/core/components/ui/Button";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { cn } from "@/core/utils/cn";
import type { TareaDto } from "../api/tareasApi";
import { useActualizarTareaMutation } from "../hooks/useTareasMutation";
import {
	desplazarFechas,
	diaLocal,
	diasDelMes,
	diasEntre,
} from "../utils/calendario";
import { esCompartida } from "./celdas";

const DIAS_SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** Cada tarea va en su vencimiento o, sin él, en su inicio (como en la API). */
export const diaDe = (tarea: TareaDto) =>
	tarea.fechaVencimiento ?? tarea.fechaInicio;

/** Fechas al soltarla en `dia`: se mueven las que tenga, conservando la duración. */
const fechasAlDia = (tarea: TareaDto, dia: string) =>
	desplazarFechas(tarea, diasEntre(diaDe(tarea) ?? dia, dia), "ambos");

/** Mes que se ve, sus días (semanas completas) y cómo moverse entre meses. */
export function useMesVisible() {
	const [{ anio, mes }, setMes] = useState(() => {
		const hoy = new Date();
		return { anio: hoy.getFullYear(), mes: hoy.getMonth() };
	});
	// `Date` normaliza el desborde: mes -1 es diciembre del año anterior.
	const ir = (fecha: Date) =>
		setMes({ anio: fecha.getFullYear(), mes: fecha.getMonth() });
	return {
		mes,
		dias: diasDelMes(anio, mes),
		titulo: new Date(anio, mes).toLocaleDateString("es-ES", {
			month: "long",
			year: "numeric",
		}),
		mover: (meses: number) => ir(new Date(anio, mes + meses)),
		irHoy: () => ir(new Date()),
	};
}

/** Anterior · Hoy · Siguiente. */
export function NavegacionFechas({
	anterior,
	siguiente,
	irHoy,
	unidad,
}: {
	anterior: () => void;
	siguiente: () => void;
	irHoy: () => void;
	unidad: "Mes" | "Semana";
}) {
	return (
		<div className="flex items-center gap-1">
			<Button
				variant="outline"
				size="sm"
				aria-label={`${unidad} anterior`}
				onClick={anterior}
			>
				<ChevronLeft className="h-4 w-4" />
			</Button>
			<Button variant="outline" size="sm" onClick={irHoy}>
				Hoy
			</Button>
			<Button
				variant="outline"
				size="sm"
				aria-label={`${unidad} siguiente`}
				onClick={siguiente}
			>
				<ChevronRight className="h-4 w-4" />
			</Button>
		</div>
	);
}

/**
 * Cuadrícula del mes (en móvil, agenda con los días que tienen tareas). Quien
 * puede editar tareas las arrastra a otro día.
 */
export function CalendarioMes({
	mes,
	dias,
	tareas,
}: {
	mes: number;
	dias: string[];
	tareas: TareaDto[];
}) {
	const { puede } = usePermisos();
	const actualizar = useActualizarTareaMutation();
	const onMover = puede("tareas:actualizar")
		? (tarea: TareaDto, dia: string) => {
				const datos = fechasAlDia(tarea, dia);
				if (datos) actualizar.mutate({ id: tarea.id, datos });
			}
		: undefined;
	const hoy = diaLocal(new Date());
	const [sobre, setSobre] = useState<string | null>(null);
	const porDia = new Map<string, TareaDto[]>();
	for (const tarea of tareas) {
		const dia = diaDe(tarea);
		if (dia) porDia.set(dia, [...(porDia.get(dia) ?? []), tarea]);
	}
	// Agenda de móvil: solo los días del mes visible que tienen tareas.
	const diasAgenda = dias.filter(
		(dia) => new Date(`${dia}T00:00`).getMonth() === mes && porDia.has(dia),
	);

	return (
		<>
			<div className="space-y-3 sm:hidden">
				{diasAgenda.map((dia) => (
					<section key={dia} className="space-y-1">
						<h2
							className={cn(
								"text-sm font-medium capitalize text-tinta-suave",
								dia === hoy && "text-indigo-400",
							)}
						>
							{new Date(`${dia}T00:00`).toLocaleDateString("es-ES", {
								weekday: "long",
								day: "numeric",
							})}
						</h2>
						{porDia.get(dia)?.map((tarea) => (
							<ChipTarea
								key={tarea.id}
								tarea={tarea}
								vencida={dia < hoy}
								className="py-2 text-sm"
							/>
						))}
					</section>
				))}
				{diasAgenda.length === 0 && (
					<p className="text-sm text-tinta-tenue">Sin tareas este mes.</p>
				)}
			</div>
			<div className="hidden rounded-lg border border-borde sm:block">
				<div className="grid grid-cols-7 bg-superficie">
					{DIAS_SEMANA.map((nombre) => (
						<div
							key={nombre}
							className="border-b border-borde px-2 py-1.5 text-xs font-medium text-tinta-tenue"
						>
							{nombre}
						</div>
					))}
					{dias.map((dia) => {
						const fecha = new Date(`${dia}T00:00`);
						return (
							<section
								key={dia}
								aria-label={fecha.toLocaleDateString("es-ES", {
									weekday: "long",
									day: "numeric",
									month: "long",
								})}
								onDragOver={
									onMover &&
									((e) => {
										// Sin `preventDefault` el navegador no permite soltar.
										e.preventDefault();
										setSobre(dia);
									})
								}
								onDragLeave={() => setSobre(null)}
								onDrop={
									onMover &&
									((e) => {
										e.preventDefault();
										setSobre(null);
										const id = Number(e.dataTransfer.getData("text/plain"));
										const tarea = tareas.find((t) => t.id === id);
										if (tarea && diaDe(tarea) !== dia) onMover(tarea, dia);
									})
								}
								className={cn(
									"min-h-24 min-w-0 space-y-1 border-r border-b border-borde p-1.5 transition-colors [&:nth-child(7n)]:border-r-0",
									fecha.getMonth() !== mes && "bg-fondo",
									sobre === dia && "bg-elevada",
								)}
							>
								<span
									className={cn(
										"inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs text-tinta-suave",
										fecha.getMonth() !== mes && "text-tinta-tenue",
										dia === hoy && "bg-indigo-600 font-semibold text-white",
									)}
								>
									{fecha.getDate()}
								</span>
								{porDia.get(dia)?.map((tarea) => (
									<ChipTarea
										key={tarea.id}
										tarea={tarea}
										vencida={dia < hoy}
										arrastrable={!!onMover}
									/>
								))}
							</section>
						);
					})}
				</div>
			</div>
		</>
	);
}

function ChipTarea({
	tarea,
	vencida,
	arrastrable = false,
	className,
}: {
	tarea: TareaDto;
	vencida: boolean;
	arrastrable?: boolean;
	className?: string;
}) {
	return (
		<Link
			to="/tareas/$id"
			params={{ id: String(tarea.id) }}
			title={tarea.titulo}
			draggable={arrastrable}
			onDragStart={(e) =>
				e.dataTransfer.setData("text/plain", String(tarea.id))
			}
			className={cn(
				"flex items-center gap-1 rounded bg-elevada px-1.5 py-0.5 text-xs text-tinta hover:bg-borde",
				vencida && "text-rose-400",
				tarea.estado === "completada" && "text-tinta-tenue line-through",
				arrastrable && "cursor-grab active:cursor-grabbing",
				className,
			)}
		>
			<PuntoColor color={tarea.color} className="h-2 w-2" />
			<span className="truncate">{tarea.titulo}</span>
			{esCompartida(tarea) && (
				<Users
					aria-label="Compartida"
					className="ml-auto h-3 w-3 shrink-0 text-tinta-tenue"
				/>
			)}
		</Link>
	);
}
