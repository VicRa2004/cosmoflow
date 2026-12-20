import type { ReactNode } from "react";
import { Card, CardHeader, CardTitle } from "@/core/components/ui/Card";
import { Tabla } from "@/core/components/ui/Table";
import type { MetricasTareasDto } from "../api/metricasApi";
import {
	diasPorSemana,
	formatearHoras,
	semanasCompletas,
} from "../utils/metricas";
import { BarrasHorizontales, BarrasSemana, Cifra, Heatmap } from "./Graficos";

export interface NombresMetricas {
	usuarios?: Map<number, string>;
	proyectos: Map<number, string>;
	organizaciones?: Map<number, string>;
}

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
	return (
		<Card className="space-y-4">
			<CardHeader className="pb-0">
				<CardTitle>{titulo}</CardTitle>
			</CardHeader>
			{children}
		</Card>
	);
}

function Subtitulo({ children }: { children: ReactNode }) {
	return (
		<h3 className="text-[13px] font-medium text-tinta-suave">{children}</h3>
	);
}

/**
 * Entregas, personas, tiempos y salud de unas métricas ya cargadas. `avance` es el
 * avance de cada proyecto (solo en la organización); sin `nombres.usuarios` no hay
 * bloque de personas (Mis métricas).
 */
export function PanelMetricas({
	metricas: { entregas, personas, tiempos, salud, actividad },
	desde,
	hasta,
	nombres,
	avance,
}: {
	metricas: MetricasTareasDto;
	desde: string;
	hasta: string;
	nombres: NombresMetricas;
	avance?: ReactNode;
}) {
	const total = entregas.porOrganizacion.reduce((n, o) => n + o.completadas, 0);
	const aTiempo =
		tiempos.aTiempo === null ? "—" : `${Math.round(tiempos.aTiempo * 100)}%`;

	return (
		<div className="space-y-4">
			<Bloque titulo="Entregas">
				<section className="space-y-2">
					<Subtitulo>Completadas por semana · {total} en el periodo</Subtitulo>
					<BarrasSemana
						semanas={semanasCompletas(entregas.porSemana, desde, hasta)}
					/>
				</section>
				<div className="grid gap-5 sm:grid-cols-2">
					<section className="space-y-2">
						<Subtitulo>Completadas por proyecto · ciclo promedio</Subtitulo>
						<BarrasHorizontales
							vacio="Nada completado en el periodo."
							filas={[...entregas.porProyecto]
								.sort((a, b) => b.completadas - a.completadas)
								.map((p) => ({
									clave: String(p.proyectoId),
									etiqueta:
										p.proyectoId === null
											? "Sin proyecto"
											: (nombres.proyectos.get(p.proyectoId) ?? "Proyecto"),
									valor: p.completadas,
									extra: formatearHoras(p.cicloHoras),
								}))}
						/>
					</section>
					{nombres.organizaciones ? (
						<section className="space-y-2">
							<Subtitulo>Completadas por organización</Subtitulo>
							<BarrasHorizontales
								vacio="Nada completado en el periodo."
								filas={entregas.porOrganizacion.map((o) => ({
									clave: String(o.organizacionId),
									etiqueta:
										o.organizacionId === null
											? "Personales"
											: (nombres.organizaciones?.get(o.organizacionId) ??
												"Organización"),
									valor: o.completadas,
								}))}
							/>
						</section>
					) : (
						avance && (
							<section className="space-y-2">
								<Subtitulo>Avance de cada proyecto</Subtitulo>
								{avance}
							</section>
						)
					)}
				</div>
			</Bloque>

			{nombres.usuarios && (
				<Bloque titulo="Personas">
					<Tabla
						etiqueta="Tareas por integrante"
						datos={[...personas].sort((a, b) => b.completadas - a.completadas)}
						clave={(p) => p.usuarioId}
						vacio="Nadie tiene tareas asignadas en este filtro."
						columnas={[
							{
								cabecera: "Integrante",
								celda: (p) =>
									nombres.usuarios?.get(p.usuarioId) ?? "Antiguo miembro",
							},
							{
								cabecera: "Completadas",
								celda: (p) => p.completadas,
								className: "text-right tabular-nums",
							},
							{
								cabecera: "Carga abierta",
								celda: (p) => p.abiertas,
								className: "text-right tabular-nums",
							},
							{
								cabecera: "Ciclo promedio",
								celda: (p) => formatearHoras(p.cicloHoras),
								className: "text-right tabular-nums",
							},
						]}
					/>
				</Bloque>
			)}

			<Bloque titulo="Tiempos">
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<Cifra
						valor={formatearHoras(tiempos.cicloHoras)}
						etiqueta="Ciclo promedio"
						detalle="De empezada a completada"
					/>
					<Cifra
						valor={formatearHoras(tiempos.revisionHoras)}
						etiqueta="Tiempo en revisión"
						detalle="Última revisión hasta completarse"
					/>
					<Cifra
						valor={aTiempo}
						etiqueta="Entregadas a tiempo"
						detalle={`De ${tiempos.conVencimiento} con vencimiento`}
					/>
				</div>
			</Bloque>

			<Bloque titulo="Salud">
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
					<Cifra
						valor={salud.vencidas}
						etiqueta="Vencidas"
						alerta={salud.vencidas > 0}
					/>
					<Cifra valor={salud.bloqueadas} etiqueta="Bloqueadas" />
					<Cifra valor={salud.sinResponsable} etiqueta="Sin responsable" />
					<Cifra
						valor={salud.estancadas}
						etiqueta="Estancadas"
						detalle="Sin cambios en 14 días"
					/>
				</div>
				<p className="text-xs text-tinta-tenue tabular-nums">
					De {salud.abiertas} abiertas.
				</p>
				<section className="space-y-2">
					<Subtitulo>Actividad: completadas por día</Subtitulo>
					<Heatmap semanas={diasPorSemana(actividad, desde, hasta)} />
				</section>
			</Bloque>
		</div>
	);
}
