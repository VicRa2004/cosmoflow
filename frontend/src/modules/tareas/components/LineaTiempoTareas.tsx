import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { getErrorMessage } from "@/core/api/client";
import { usePermisos } from "@/core/auth/usePermisos";
import {
	AvisoListaRecortada,
	textoListaRecortada,
} from "@/core/components/ui/AvisoListaRecortada";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { Spinner } from "@/core/components/ui/Spinner";
import { cn } from "@/core/utils/cn";
import type { ObtenerTareasParams, TareaDto } from "../api/tareasApi";
import { useActualizarTareaMutation } from "../hooks/useTareasMutation";
import { useTareasQuery } from "../hooks/useTareasQuery";
import { diaLocal, diasDelRango, sumarDias } from "../utils/calendario";
import { BarraLineaTiempo, ID_AYUDA_BARRA } from "./BarraLineaTiempo";
import { NavegacionFechas } from "./CalendarioMes";
import { LIMITE_VISTA } from "./CalendarioTareas";

type Zoom = "semana" | "mes";
type Fechas = Pick<TareaDto, "fechaInicio" | "fechaVencimiento">;

const inicioDe = (t: Fechas) => t.fechaInicio ?? t.fechaVencimiento;
const finDe = (t: Fechas) => t.fechaVencimiento ?? t.fechaInicio;

function tituloRango(dias: string[], zoom: Zoom) {
	const fecha = (dia: string, opciones: Intl.DateTimeFormatOptions) =>
		new Date(`${dia}T00:00`).toLocaleDateString("es-ES", opciones);
	if (zoom === "mes") return fecha(dias[0], { month: "long", year: "numeric" });
	return `${fecha(dias[0], { day: "numeric", month: "short" })} – ${fecha(
		dias[dias.length - 1],
		{ day: "numeric", month: "short", year: "numeric" },
	)}`;
}

/**
 * Gantt de las tareas de la lista: barras de inicio a vencimiento por semana o mes.
 * Las que no tienen fechas van aparte, en «Sin programar».
 */
export function LineaTiempoTareas({
	filtros,
}: {
	filtros: Omit<ObtenerTareasParams, "pagina" | "limite" | "estado">;
}) {
	const { puede } = usePermisos();
	const editable = puede("tareas:actualizar");
	const actualizar = useActualizarTareaMutation();
	const hoy = diaLocal(new Date());
	const [zoom, setZoom] = useState<Zoom>("semana");
	const [ancla, setAncla] = useState(hoy);
	// Fechas recién soltadas: la barra no vuelve atrás mientras se guarda.
	const [guardando, setGuardando] = useState<Map<number, Fechas>>(
		() => new Map(),
	);
	const { data, isLoading, isFetching, error } = useTareasQuery({
		...filtros,
		pagina: 1,
		limite: LIMITE_VISTA,
	});

	if (isLoading) return <Spinner />;
	if (error || !data) {
		return (
			<p role="alert" className="text-sm text-rose-400">
				{getErrorMessage(error)}
			</p>
		);
	}

	const dias = diasDelRango(ancla, zoom);
	const desde = dias[0];
	const hasta = dias[dias.length - 1];
	const tareas = data.datos
		.filter((t) => t.estado !== "cancelada")
		.map((t) => ({ ...t, ...guardando.get(t.id) }));
	const sinProgramar = tareas.filter((t) => !inicioDe(t));
	const enRango = tareas
		.filter((t) => {
			const inicio = inicioDe(t);
			const fin = finDe(t);
			return inicio && fin && inicio <= hasta && fin >= desde;
		})
		.sort((a, b) => (inicioDe(a) ?? "").localeCompare(inicioDe(b) ?? ""));

	const cambiar = (tarea: TareaDto, fechas: Fechas) => {
		setGuardando((m) => new Map(m).set(tarea.id, fechas));
		actualizar.mutate(
			{ id: tarea.id, datos: fechas },
			{
				onSettled: () =>
					setGuardando((m) => {
						const sin = new Map(m);
						sin.delete(tarea.id);
						return sin;
					}),
			},
		);
	};
	const avanzar = (n: number) => {
		if (zoom === "semana") return setAncla(sumarDias(ancla, 7 * n));
		const fecha = new Date(`${ancla}T00:00`);
		setAncla(diaLocal(new Date(fecha.getFullYear(), fecha.getMonth() + n, 1)));
	};
	const columnas = { gridTemplateColumns: `repeat(${dias.length}, 1fr)` };

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="text-base font-medium capitalize text-tinta">
					{tituloRango(dias, zoom)}
				</h2>
				<div className="flex items-center gap-2">
					{isFetching && <Spinner size="sm" />}
					<fieldset className="inline-flex rounded-md border border-borde bg-superficie p-0.5">
						<legend className="sr-only">Escala</legend>
						{(["semana", "mes"] as const).map((valor) => (
							<button
								key={valor}
								type="button"
								aria-pressed={zoom === valor}
								onClick={() => setZoom(valor)}
								className={cn(
									"h-7 rounded px-2.5 text-sm text-tinta-tenue capitalize hover:text-tinta",
									zoom === valor && "bg-elevada font-medium text-tinta",
								)}
							>
								{valor}
							</button>
						))}
					</fieldset>
					<NavegacionFechas
						unidad={zoom === "semana" ? "Semana" : "Mes"}
						anterior={() => avanzar(-1)}
						siguiente={() => avanzar(1)}
						irHoy={() => setAncla(hoy)}
					/>
				</div>
			</div>

			{editable && (
				<p id={ID_AYUDA_BARRA} className="sr-only">
					Flechas: mover un día. Mayús y flechas: cambiar el vencimiento.
				</p>
			)}

			<div className="grid gap-3 lg:grid-cols-[1fr_15rem]">
				<div className="overflow-x-auto rounded-lg border border-borde">
					<div
						className="bg-superficie"
						style={{ minWidth: `calc(12rem + ${dias.length} * 2.25rem)` }}
					>
						<div className="flex border-b border-borde">
							<div className="w-48 shrink-0 px-3 py-1.5 text-xs font-medium text-tinta-tenue">
								Tarea
							</div>
							<div className="grid flex-1" style={columnas}>
								{dias.map((dia) => {
									const fecha = new Date(`${dia}T00:00`);
									return (
										<div
											key={dia}
											className={cn(
												"border-l border-borde py-1.5 text-center text-xs text-tinta-tenue",
												dia === hoy && "font-semibold text-indigo-400",
											)}
										>
											{zoom === "semana" &&
												fecha.toLocaleDateString("es-ES", {
													weekday: "short",
												})}{" "}
											{fecha.getDate()}
										</div>
									);
								})}
							</div>
						</div>
						{enRango.map((tarea) => (
							<div
								key={tarea.id}
								className="flex border-b border-borde last:border-b-0"
							>
								<Link
									to="/tareas/$id"
									params={{ id: String(tarea.id) }}
									className="flex w-48 shrink-0 items-center gap-2 px-3 py-2 text-sm text-tinta hover:text-indigo-400"
								>
									<PuntoColor color={tarea.color} />
									<span className="truncate">{tarea.titulo}</span>
								</Link>
								<div
									data-dias
									className="grid flex-1 bg-fondo py-1"
									style={{
										...columnas,
										// Una línea por día, sin pintar un div por celda.
										backgroundImage:
											"linear-gradient(to right, var(--color-borde) 1px, transparent 1px)",
										backgroundSize: `calc(100% / ${dias.length}) 100%`,
									}}
								>
									<BarraLineaTiempo
										tarea={tarea}
										dias={dias}
										hoy={hoy}
										editable={editable}
										onCambiar={cambiar}
									/>
								</div>
							</div>
						))}
						{enRango.length === 0 && (
							<p className="px-3 py-8 text-center text-sm text-tinta-tenue">
								Ninguna tarea con fechas en este periodo.
							</p>
						)}
					</div>
				</div>

				{sinProgramar.length > 0 && (
					<section
						aria-labelledby="sin-programar"
						className="space-y-1 self-start rounded-lg border border-borde bg-superficie p-2"
					>
						<h3
							id="sin-programar"
							className="flex items-center justify-between px-1 text-sm font-medium text-tinta"
						>
							Sin programar
							<span className="text-xs font-normal text-tinta-tenue">
								{sinProgramar.length}
							</span>
						</h3>
						{sinProgramar.map((tarea) => (
							<Link
								key={tarea.id}
								to="/tareas/$id"
								params={{ id: String(tarea.id) }}
								className="flex items-center gap-2 rounded px-1.5 py-1 text-sm text-tinta hover:bg-elevada"
							>
								<PuntoColor color={tarea.color} className="h-2 w-2" />
								<span className="truncate">{tarea.titulo}</span>
							</Link>
						))}
					</section>
				)}
			</div>

			<AvisoListaRecortada
				aviso={textoListaRecortada({
					limite: LIMITE_VISTA,
					total: data.totalElementos,
					nombre: "tareas",
					femenino: true,
				})}
			>
				Usa la búsqueda o la lista para ver el resto.
			</AvisoListaRecortada>
		</div>
	);
}
