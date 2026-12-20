import type { ReactNode } from "react";
import { cn } from "@/core/utils/cn";
import { formatearDia } from "@/modules/tareas/components/celdas";
import { formatearSemana } from "../utils/metricas";

/** Número destacado con su etiqueta; `alerta` lo marca en rojo. */
export function Cifra({
	valor,
	etiqueta,
	detalle,
	alerta = false,
}: {
	valor: ReactNode;
	etiqueta: string;
	detalle?: string;
	alerta?: boolean;
}) {
	return (
		<div className="rounded-md border border-borde p-3">
			<p
				className={cn(
					"text-2xl font-semibold tabular-nums text-tinta",
					alerta && "text-rose-400",
				)}
			>
				{valor}
			</p>
			<p className="text-xs text-tinta-suave">{etiqueta}</p>
			{detalle && <p className="text-xs text-tinta-tenue">{detalle}</p>}
		</div>
	);
}

/** Completadas por semana: una barra por semana, con el valor al pasar el ratón. */
export function BarrasSemana({
	semanas,
}: {
	semanas: { semana: string; completadas: number }[];
}) {
	const max = Math.max(1, ...semanas.map((s) => s.completadas));
	// Etiquetas del eje: unas 6 como mucho, para que no choquen.
	const paso = Math.ceil(semanas.length / 6);
	return (
		<div className="space-y-1">
			<ul className="flex h-36 items-end gap-0.5 border-b border-borde">
				{semanas.map(({ semana, completadas }) => {
					const texto = `Semana del ${formatearSemana(semana)}: ${completadas} completadas`;
					return (
						<li
							key={semana}
							aria-label={texto}
							title={texto}
							className="group flex h-full flex-1 items-end"
						>
							<div
								className="w-full rounded-t bg-indigo-500 transition-opacity group-hover:opacity-80"
								style={{
									height: `${(completadas / max) * 100}%`,
									minHeight: completadas ? 2 : 0,
								}}
							/>
						</li>
					);
				})}
			</ul>
			<div aria-hidden className="flex gap-0.5 text-[11px] text-tinta-tenue">
				{semanas.map(({ semana }, i) => (
					<span key={semana} className="flex-1 truncate">
						{i % paso === 0 ? formatearSemana(semana) : ""}
					</span>
				))}
			</div>
		</div>
	);
}

/** Lista de barras horizontales: etiqueta, barra proporcional y valor (y un dato extra). */
export function BarrasHorizontales({
	filas,
	vacio,
}: {
	filas: { clave: string; etiqueta: string; valor: number; extra?: string }[];
	vacio: string;
}) {
	if (filas.length === 0) {
		return <p className="text-sm text-tinta-tenue">{vacio}</p>;
	}
	const max = Math.max(1, ...filas.map((f) => f.valor));
	return (
		<ul className="space-y-2 text-sm">
			{filas.map(({ clave, etiqueta, valor, extra }) => (
				<li key={clave} className="space-y-1">
					<div className="flex justify-between gap-2">
						<span className="truncate text-tinta">{etiqueta}</span>
						<span className="shrink-0 tabular-nums text-tinta-suave">
							{valor}
							{extra && <span className="text-tinta-tenue"> · {extra}</span>}
						</span>
					</div>
					<div aria-hidden className="h-1.5 rounded-full bg-elevada">
						<div
							className="h-full rounded-full bg-indigo-500"
							style={{ width: `${(valor / max) * 100}%` }}
						/>
					</div>
				</li>
			))}
		</ul>
	);
}

const NIVELES = [
	"bg-elevada",
	"bg-indigo-500/30",
	"bg-indigo-500/55",
	"bg-indigo-500/80",
	"bg-indigo-500",
];
const nivel = (n: number) =>
	n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4;
const DIAS = ["L", "M", "X", "J", "V", "S", "D"];

/** Heatmap de completadas por día: columnas = semanas, filas = lunes a domingo. */
export function Heatmap({
	semanas,
}: {
	semanas: { dia: string; completadas: number | null }[][];
}) {
	return (
		<div className="space-y-2">
			<div className="flex gap-1 overflow-x-auto pb-1">
				<div
					aria-hidden
					className="grid shrink-0 grid-rows-7 gap-1 text-[10px] leading-3 text-tinta-tenue"
				>
					{DIAS.map((d) => (
						<span key={d} className="size-3">
							{d}
						</span>
					))}
				</div>
				{semanas.map((dias) => (
					<div key={dias[0].dia} className="grid shrink-0 grid-rows-7 gap-1">
						{dias.map(({ dia, completadas }) =>
							completadas === null ? (
								<span key={dia} className="size-3" />
							) : (
								<span
									key={dia}
									role="img"
									title={`${formatearDia(dia)}: ${completadas} completadas`}
									aria-label={`${formatearDia(dia)}: ${completadas} completadas`}
									className={cn(
										"size-3 rounded-sm",
										NIVELES[nivel(completadas)],
									)}
								/>
							),
						)}
					</div>
				))}
			</div>
			<div className="flex items-center gap-1 text-[11px] text-tinta-tenue">
				Menos
				{NIVELES.map((clase) => (
					<span
						key={clase}
						aria-hidden
						className={cn("size-3 rounded-sm", clase)}
					/>
				))}
				Más
			</div>
		</div>
	);
}
